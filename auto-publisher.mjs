#!/usr/bin/env node
/**
 * KikiTrades Auto-Publisher
 *
 * อ่าน publishing-log.md หา content ที่ "Checked & Ready"
 * ถ้าถึงเวลาแล้ว → โพสต์ผ่าน Facebook Graph API → อัพเดท log
 *
 * ใช้งาน:
 *   node auto-publisher.mjs                  # โพสต์ content ที่ถึงเวลา
 *   node auto-publisher.mjs --dry-run        # แสดงว่าจะโพสต์อะไร แต่ไม่โพสต์จริง
 *   node auto-publisher.mjs --schedule-all   # ตั้งเวลาโพสต์ล่วงหน้าบน Facebook (ไม่ต้องรัน cron)
 *
 * Environment variables:
 *   FB_PAGE_ACCESS_TOKEN  — Facebook Page Access Token
 *   FB_PAGE_ID            — Facebook Page ID
 *
 * ตั้ง Task Scheduler:
 *   schtasks /create /tn "KikiTrades AutoPublish" /tr "node \"C:\Users\man\Desktop\agent team\auto-publisher.mjs\"" /sc hourly /mo 1
 */

import { readFileSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ============================================================
// Config
// ============================================================

const FB_API_VERSION = process.env.FB_API_VERSION || "v22.0";
const FB_BASE_URL = `https://graph.facebook.com/${FB_API_VERSION}`;
const LOG_FILE = join(__dirname, "publishing-log.md");

const DRY_RUN = process.argv.includes("--dry-run");
const SCHEDULE_ALL = process.argv.includes("--schedule-all");

// Thai month abbreviations → month number (0-indexed)
const THAI_MONTHS = {
  "ม.ค.": 0, "ก.พ.": 1, "มี.ค.": 2, "เม.ย.": 3,
  "พ.ค.": 4, "มิ.ย.": 5, "ก.ค.": 6, "ส.ค.": 7,
  "ก.ย.": 8, "ต.ค.": 9, "พ.ย.": 10, "ธ.ค.": 11,
};

// ============================================================
// Helpers
// ============================================================

function log(msg) {
  const ts = new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok" });
  console.log(`[${ts}] ${msg}`);
}

function parseThaiDate(dateStr) {
  // Format: "21 มี.ค. 2026 11:00" or "21 มี.ค. 2026"
  const match = dateStr.trim().match(
    /(\d{1,2})\s+(ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/
  );
  if (!match) return null;

  const day = parseInt(match[1]);
  const month = THAI_MONTHS[match[2]];
  const year = parseInt(match[3]);
  const hour = match[4] ? parseInt(match[4]) : 0;
  const minute = match[5] ? parseInt(match[5]) : 0;

  // Create date in Bangkok timezone (UTC+7)
  const utc = Date.UTC(year, month, day, hour - 7, minute);
  return new Date(utc);
}

function extractFileFromNotes(notes) {
  // Extract filename from notes like "ไฟล์: ready-fb-post-stagflation.txt"
  const match = notes.match(/ไฟล์:\s*(ready-[^\s/|]+\.txt)/);
  return match ? match[1] : null;
}

function parseLogEntries(logContent) {
  const lines = logContent.split("\n");
  const entries = [];

  for (const line of lines) {
    // Skip non-table rows
    if (!line.startsWith("|") || line.includes("---") || line.includes("Date")) continue;

    const cols = line.split("|").map((c) => c.trim()).filter(Boolean);
    if (cols.length < 7) continue;

    entries.push({
      date: cols[0],
      platform: cols[1],
      title: cols[2],
      type: cols[3],
      status: cols[4],
      link: cols[5],
      autoManual: cols[6],
      notes: cols[7] || "",
      rawLine: line,
    });
  }

  return entries;
}

// ============================================================
// Facebook API
// ============================================================

async function fbPublishPost(message, scheduledTime = null) {
  const token = process.env.FB_PAGE_ACCESS_TOKEN;
  const pageId = process.env.FB_PAGE_ID;

  if (!token || !pageId) {
    throw new Error("FB_PAGE_ACCESS_TOKEN and FB_PAGE_ID must be set");
  }

  const body = { message, access_token: token };

  if (scheduledTime) {
    // Facebook scheduled post (Unix timestamp, 10min-75days from now)
    body.published = false;
    body.scheduled_publish_time = Math.floor(scheduledTime.getTime() / 1000);
  }

  const res = await fetch(`${FB_BASE_URL}/${pageId}/feed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await res.json();

  if (data.error) {
    const hint =
      data.error.code === 190 ? " (Token หมดอายุ — สร้างใหม่)" :
      data.error.code === 4 ? " (Rate limit — รอแล้วลองใหม่)" : "";
    throw new Error(`FB API Error [${data.error.code}]: ${data.error.message}${hint}`);
  }

  const postId = data.id;
  const url = `https://www.facebook.com/${postId.replace("_", "/posts/")}`;
  return { postId, url };
}

async function fbPublishPhoto(photoUrl, caption) {
  const token = process.env.FB_PAGE_ACCESS_TOKEN;
  const pageId = process.env.FB_PAGE_ID;

  if (!token || !pageId) {
    throw new Error("FB_PAGE_ACCESS_TOKEN and FB_PAGE_ID must be set");
  }

  const body = { url: photoUrl, access_token: token };
  if (caption) body.message = caption;

  const res = await fetch(`${FB_BASE_URL}/${pageId}/photos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await res.json();

  if (data.error) {
    throw new Error(`FB API Error [${data.error.code}]: ${data.error.message}`);
  }

  return { postId: data.post_id || data.id, photoId: data.id };
}

// ============================================================
// Main
// ============================================================

async function main() {
  log("=== KikiTrades Auto-Publisher ===");

  if (DRY_RUN) log("** DRY RUN — จะไม่โพสต์จริง **");
  if (SCHEDULE_ALL) log("** SCHEDULE ALL — ตั้งเวลาโพสต์ล่วงหน้าบน Facebook **");

  // Check env
  if (!DRY_RUN && (!process.env.FB_PAGE_ACCESS_TOKEN || !process.env.FB_PAGE_ID)) {
    log("ERROR: ตั้ง FB_PAGE_ACCESS_TOKEN และ FB_PAGE_ID ก่อนรัน");
    log("  export FB_PAGE_ACCESS_TOKEN=your_token");
    log("  export FB_PAGE_ID=your_page_id");
    process.exit(1);
  }

  // Read log
  let logContent;
  try {
    logContent = readFileSync(LOG_FILE, "utf-8");
  } catch (e) {
    log(`ERROR: อ่าน ${LOG_FILE} ไม่ได้ — ${e.message}`);
    process.exit(1);
  }

  const entries = parseLogEntries(logContent);
  const now = new Date();
  let published = 0;
  let scheduled = 0;

  log(`พบ ${entries.length} entries ใน log`);

  for (const entry of entries) {
    // Only process Facebook posts that are ready
    if (entry.platform !== "Facebook") continue;
    if (!entry.status.includes("Checked & Ready")) continue;

    const scheduledDate = parseThaiDate(entry.date);
    if (!scheduledDate) {
      log(`  SKIP: "${entry.title}" — parse วันที่ไม่ได้: "${entry.date}"`);
      continue;
    }

    // Extract ready file
    const readyFile = extractFileFromNotes(entry.notes);
    if (!readyFile) {
      log(`  SKIP: "${entry.title}" — หาไฟล์ ready ไม่เจอใน notes`);
      continue;
    }

    // Read content
    let content;
    try {
      content = readFileSync(join(__dirname, readyFile), "utf-8").trim();
    } catch (e) {
      log(`  SKIP: "${entry.title}" — อ่านไฟล์ ${readyFile} ไม่ได้`);
      continue;
    }

    // Mode: schedule all future posts on Facebook
    if (SCHEDULE_ALL) {
      const tenMinFromNow = new Date(now.getTime() + 11 * 60 * 1000);
      if (scheduledDate <= tenMinFromNow) {
        log(`  SKIP: "${entry.title}" — เวลาผ่านไปแล้วหรือใกล้เกินไป ใช้ mode ปกติแทน`);
        continue;
      }

      log(`  SCHEDULE: "${entry.title}" → ${scheduledDate.toISOString()}`);

      if (!DRY_RUN) {
        try {
          const result = await fbPublishPost(content, scheduledDate);
          // Update log
          const newLine = entry.rawLine
            .replace("✅ Checked & Ready", "⏰ Scheduled")
            .replace(/\| — \|/, `| ${result.url} |`);
          logContent = logContent.replace(entry.rawLine, newLine);
          log(`    ✅ Scheduled! Post ID: ${result.postId}`);
          scheduled++;
        } catch (e) {
          log(`    ❌ Error: ${e.message}`);
        }
      }
      continue;
    }

    // Mode: publish now (if time has passed)
    if (scheduledDate > now) {
      const diff = Math.round((scheduledDate - now) / 60000);
      log(`  WAIT: "${entry.title}" — อีก ${diff} นาที (${scheduledDate.toISOString()})`);
      continue;
    }

    log(`  PUBLISH: "${entry.title}"`);

    if (!DRY_RUN) {
      try {
        const result = await fbPublishPost(content);

        // Update log entry
        const ts = new Date().toLocaleString("th-TH", {
          timeZone: "Asia/Bangkok",
          day: "numeric", month: "short", year: "numeric",
          hour: "2-digit", minute: "2-digit",
        });
        const newLine = entry.rawLine
          .replace("✅ Checked & Ready", "✅ Published")
          .replace(/\| — \|/, `| ${result.url} |`);
        logContent = logContent.replace(entry.rawLine, newLine);
        log(`    ✅ Published! URL: ${result.url}`);
        published++;

        // Rate limit protection — wait 2s between posts
        await new Promise((r) => setTimeout(r, 2000));
      } catch (e) {
        log(`    ❌ Error: ${e.message}`);
        // Update log with error
        const newLine = entry.rawLine
          .replace("✅ Checked & Ready", "❌ Failed");
        logContent = logContent.replace(entry.rawLine, newLine);
      }
    } else {
      log(`    (dry-run) จะโพสต์: ${content.substring(0, 80)}...`);
      published++;
    }
  }

  // Save updated log
  if (!DRY_RUN && (published > 0 || scheduled > 0)) {
    writeFileSync(LOG_FILE, logContent, "utf-8");
    log(`อัพเดท log เรียบร้อย`);
  }

  log(`\nสรุป: โพสต์แล้ว ${published} | ตั้งเวลา ${scheduled} | Dry-run: ${DRY_RUN}`);
}

main().catch((e) => {
  log(`FATAL: ${e.message}`);
  process.exit(1);
});
