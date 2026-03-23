#!/usr/bin/env node
/**
 * TikTok Content Posting MCP Server
 *
 * Provides tools to publish videos and photos to TikTok
 * via the TikTok Content Posting API. Designed for KikiTrades content automation.
 *
 * Required environment variables:
 * - TIKTOK_ACCESS_TOKEN: OAuth Access Token from TikTok Developer
 *
 * Optional:
 * - TIKTOK_API_VERSION: API version (default: v2)
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import axios, { AxiosError } from "axios";

// ============================================================
// Constants
// ============================================================

const TIKTOK_API_VERSION = process.env.TIKTOK_API_VERSION || "v2";
const TIKTOK_BASE_URL = `https://open.tiktokapis.com/${TIKTOK_API_VERSION}`;
const CAPTION_LIMIT = 2200;

// ============================================================
// Types
// ============================================================

interface TikTokPublishResponse {
  data: {
    publish_id: string;
    upload_url?: string;
  };
  error: {
    code: string;
    message: string;
    log_id: string;
  };
}

interface TikTokStatusResponse {
  data: {
    status: string;
    fail_reason?: string;
    publicaly_available_post_id?: string[];
  };
  error: {
    code: string;
    message: string;
    log_id: string;
  };
}

interface TikTokCreatorInfoResponse {
  data: {
    creator_avatar_url: string;
    creator_username: string;
    creator_nickname: string;
    privacy_level_options: string[];
    comment_disabled: boolean;
    duet_disabled: boolean;
    stitch_disabled: boolean;
    max_video_post_duration_sec: number;
  };
  error: {
    code: string;
    message: string;
    log_id: string;
  };
}

// ============================================================
// Configuration Helpers
// ============================================================

function getAccessToken(): string {
  const token = process.env.TIKTOK_ACCESS_TOKEN;
  if (!token) {
    throw new Error(
      "TIKTOK_ACCESS_TOKEN environment variable is required. " +
      "Get one from: https://developers.tiktok.com/"
    );
  }
  return token;
}

// ============================================================
// API Client
// ============================================================

async function tiktokApiRequest<T>(
  endpoint: string,
  method: "GET" | "POST" = "POST",
  data?: Record<string, unknown>
): Promise<T> {
  const token = getAccessToken();

  try {
    const response = await axios({
      method,
      url: `${TIKTOK_BASE_URL}${endpoint}`,
      data: method === "POST" ? data : undefined,
      params: method === "GET" ? data : undefined,
      timeout: 30000,
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
        "Accept": "application/json"
      }
    });
    return response.data as T;
  } catch (error) {
    throw error;
  }
}

function handleTiktokError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response) {
      const tiktokError = error.response.data?.error;
      if (tiktokError) {
        const code = tiktokError.code || "unknown";
        const msg = tiktokError.message || "Unknown TikTok error";
        const logId = tiktokError.log_id ? ` (log_id: ${tiktokError.log_id})` : "";

        let hint = "";
        switch (code) {
          case "access_token_invalid":
          case "token_not_authorized":
            hint = "\n→ Token หมดอายุหรือไม่ถูกต้อง กรุณาสร้าง Access Token ใหม่จาก TikTok Developer Portal";
            break;
          case "rate_limit_exceeded":
            hint = "\n→ Rate limit exceeded (6 req/min) รอสักครู่แล้วลองใหม่";
            break;
          case "spam_risk_too_many_posts":
            hint = "\n→ โพสต์เกินจำนวนที่อนุญาต (~15/วัน) ลองใหม่พรุ่งนี้";
            break;
          case "unaudited_client_can_only_post_to_private_accounts":
            hint = "\n→ App ยังไม่ผ่าน audit — โพสต์ได้เฉพาะ SELF_ONLY mode\n→ ยื่น audit ที่: https://developers.tiktok.com/";
            break;
          case "scope_not_authorized":
            hint = "\n→ Token ไม่มี scope ที่ต้องการ ตรวจสอบว่ามี video.publish scope";
            break;
          case "invalid_publish_id":
            hint = "\n→ Publish ID ไม่ถูกต้องหรือหมดอายุ";
            break;
          case "url_not_reachable":
            hint = "\n→ TikTok ไม่สามารถเข้าถึง URL ที่ให้ ตรวจสอบว่าเป็น public URL";
            break;
        }

        return `TikTok API Error [${code}]${logId}: ${msg}${hint}`;
      }
      return `HTTP Error ${error.response.status}: ${JSON.stringify(error.response.data)}`;
    } else if (error.code === "ECONNABORTED") {
      return "Error: Request timeout — TikTok API ไม่ตอบกลับ ลองใหม่อีกครั้ง";
    }
  }

  if (error instanceof Error) {
    return `Error: ${error.message}`;
  }
  return `Error: Unexpected error — ${String(error)}`;
}

// ============================================================
// Zod Schemas
// ============================================================

const PrivacyLevelEnum = z.enum([
  "PUBLIC_TO_EVERYONE",
  "MUTUAL_FOLLOW_FRIENDS",
  "FOLLOWER_OF_CREATOR",
  "SELF_ONLY"
]);

const PublishVideoSchema = z.object({
  video_url: z.string()
    .url("URL วิดีโอไม่ถูกต้อง")
    .describe("Public URL ของวิดีโอที่จะโพสต์ (TikTok จะ pull จาก URL นี้)"),
  caption: z.string()
    .max(CAPTION_LIMIT, `Caption เกินขีดจำกัด ${CAPTION_LIMIT} ตัวอักษร`)
    .default("")
    .describe("ข้อความประกอบวิดีโอ รองรับ emoji และ hashtag (สูงสุด 2200 ตัวอักษร)"),
  privacy_level: PrivacyLevelEnum
    .default("SELF_ONLY")
    .describe("ระดับความเป็นส่วนตัว (App ที่ยังไม่ผ่าน audit ใช้ได้เฉพาะ SELF_ONLY)"),
  disable_comment: z.boolean()
    .default(false)
    .describe("ปิดคอมเมนต์"),
  disable_duet: z.boolean()
    .default(false)
    .describe("ปิด Duet"),
  disable_stitch: z.boolean()
    .default(false)
    .describe("ปิด Stitch"),
  video_cover_timestamp_ms: z.number()
    .int()
    .min(0)
    .optional()
    .describe("Timestamp (ms) สำหรับเลือกหน้าปกวิดีโอ")
}).strict();

const PublishPhotoSchema = z.object({
  photo_urls: z.array(
    z.string().url("URL รูปภาพไม่ถูกต้อง")
  )
    .min(1, "ต้องมีรูปภาพอย่างน้อย 1 รูป")
    .max(35, "รูปภาพสูงสุด 35 รูป")
    .describe("Array ของ public URL รูปภาพ (1-35 รูป)"),
  caption: z.string()
    .max(CAPTION_LIMIT, `Caption เกินขีดจำกัด ${CAPTION_LIMIT} ตัวอักษร`)
    .default("")
    .describe("ข้อความประกอบรูปภาพ รองรับ emoji และ hashtag (สูงสุด 2200 ตัวอักษร)"),
  privacy_level: PrivacyLevelEnum
    .default("SELF_ONLY")
    .describe("ระดับความเป็นส่วนตัว"),
  disable_comment: z.boolean()
    .default(false)
    .describe("ปิดคอมเมนต์")
}).strict();

const CheckStatusSchema = z.object({
  publish_id: z.string()
    .min(1, "ต้องระบุ Publish ID")
    .describe("Publish ID ที่ได้จากการโพสต์ (จาก tiktok_publish_video หรือ tiktok_publish_photo)")
}).strict();

const GetCreatorInfoSchema = z.object({}).strict();

// ============================================================
// MCP Server
// ============================================================

const server = new McpServer({
  name: "tiktok-mcp-server",
  version: "1.0.0"
});

// --- Tool 1: Publish Video ---
server.registerTool(
  "tiktok_publish_video",
  {
    title: "Publish Video to TikTok",
    description: `โพสต์วิดีโอไปยัง TikTok จาก public URL

วิธีทำงาน:
- TikTok จะ pull วิดีโอจาก URL ที่ให้ (ต้องเป็น public URL)
- ใช้เวลาประมวลผล อาจใช้เวลาหลายนาที
- ใช้ tiktok_check_status เพื่อเช็คสถานะหลังโพสต์

⚠️ App ที่ยังไม่ผ่าน audit จะโพสต์ได้เฉพาะ SELF_ONLY mode

Args:
  - video_url (string): Public URL ของวิดีโอ
  - caption (string): ข้อความประกอบ (สูงสุด 2200 chars)
  - privacy_level (string): PUBLIC_TO_EVERYONE, MUTUAL_FOLLOW_FRIENDS, FOLLOWER_OF_CREATOR, SELF_ONLY
  - disable_comment, disable_duet, disable_stitch (boolean)
  - video_cover_timestamp_ms (number, optional)

Returns:
  { "publish_id": string, "status": string }`,
    inputSchema: PublishVideoSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      const body = {
        post_info: {
          title: params.caption,
          privacy_level: params.privacy_level,
          disable_comment: params.disable_comment,
          disable_duet: params.disable_duet,
          disable_stitch: params.disable_stitch,
          ...(params.video_cover_timestamp_ms !== undefined && {
            video_cover_timestamp_ms: params.video_cover_timestamp_ms
          })
        },
        source_info: {
          source: "PULL_FROM_URL",
          video_url: params.video_url
        }
      };

      const result = await tiktokApiRequest<TikTokPublishResponse>(
        "/post/publish/video/init/",
        "POST",
        body
      );

      if (result.error && result.error.code !== "ok") {
        return {
          content: [{
            type: "text" as const,
            text: `TikTok API Error [${result.error.code}]: ${result.error.message}`
          }]
        };
      }

      const publishId = result.data.publish_id;

      return {
        content: [{
          type: "text" as const,
          text: `✅ เริ่มอัพโหลดวิดีโอเรียบร้อย!\n\nPublish ID: ${publishId}\nStatus: PROCESSING\nPrivacy: ${params.privacy_level}\nCaption: ${params.caption.substring(0, 100)}${params.caption.length > 100 ? "..." : ""}\n\n💡 ใช้ tiktok_check_status กับ publish_id นี้เพื่อเช็คสถานะ`
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleTiktokError(error)
        }]
      };
    }
  }
);

// --- Tool 2: Publish Photo ---
server.registerTool(
  "tiktok_publish_photo",
  {
    title: "Publish Photo(s) to TikTok",
    description: `โพสต์รูปภาพ (carousel) ไปยัง TikTok

สามารถ:
- โพสต์รูปเดียวหรือหลายรูป (carousel, สูงสุด 35 รูป)
- ใส่ caption พร้อม hashtag

⚠️ App ที่ยังไม่ผ่าน audit จะโพสต์ได้เฉพาะ SELF_ONLY mode

Args:
  - photo_urls (string[]): Array ของ public URL รูปภาพ (1-35 รูป)
  - caption (string): ข้อความประกอบ (สูงสุด 2200 chars)
  - privacy_level (string): ระดับความเป็นส่วนตัว
  - disable_comment (boolean)

Returns:
  { "publish_id": string, "status": string }`,
    inputSchema: PublishPhotoSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      // Step 1: Initialize upload to get upload_url
      const initBody = {
        media_type: "PHOTO",
        post_mode: "MEDIA_UPLOAD",
        post_info: {
          description: params.caption
        },
        source_info: {
          source: "FILE_UPLOAD",
          photo_count: params.photo_urls.length
        }
      };

      const initResult = await tiktokApiRequest<TikTokPublishResponse>(
        "/post/publish/content/init/",
        "POST",
        initBody
      );

      if (initResult.error && initResult.error.code !== "ok") {
        return {
          content: [{
            type: "text" as const,
            text: `TikTok API Error [${initResult.error.code}]: ${initResult.error.message}`
          }]
        };
      }

      const publishId = initResult.data.publish_id;
      const uploadUrl = initResult.data.upload_url;

      if (!uploadUrl) {
        return {
          content: [{
            type: "text" as const,
            text: `✅ เริ่มอัพโหลดรูปภาพเรียบร้อย! (ไม่ได้ upload_url)\n\nPublish ID: ${publishId}\n\n💡 ใช้ tiktok_check_status กับ publish_id นี้เพื่อเช็คสถานะ`
          }]
        };
      }

      // Step 2: Download each photo and upload to TikTok
      for (let i = 0; i < params.photo_urls.length; i++) {
        const photoUrl = params.photo_urls[i];

        // Download the photo
        const photoResponse = await axios.get(photoUrl, {
          responseType: "arraybuffer",
          timeout: 30000
        });

        const photoBuffer = Buffer.from(photoResponse.data);
        const contentType = photoResponse.headers["content-type"] || "image/png";

        // Upload to TikTok
        await axios.put(uploadUrl, photoBuffer, {
          headers: {
            "Content-Type": contentType,
            "Content-Length": photoBuffer.length.toString()
          },
          timeout: 60000
        });
      }

      return {
        content: [{
          type: "text" as const,
          text: `✅ อัพโหลดรูปภาพเรียบร้อย!\n\nPublish ID: ${publishId}\nจำนวนรูป: ${params.photo_urls.length}\nStatus: PROCESSING\nCaption: ${params.caption.substring(0, 100)}${params.caption.length > 100 ? "..." : ""}\n\n💡 ใช้ tiktok_check_status กับ publish_id นี้เพื่อเช็คสถานะ\n📥 รูปจะถูกส่งไป TikTok inbox ให้กดโพสต์จากแอพ TikTok`
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleTiktokError(error)
        }]
      };
    }
  }
);

// --- Tool 3: Check Publish Status ---
server.registerTool(
  "tiktok_check_status",
  {
    title: "Check TikTok Publish Status",
    description: `เช็คสถานะการโพสต์บน TikTok

สถานะที่เป็นไปได้:
- PROCESSING_UPLOAD: กำลังอัพโหลด
- PROCESSING_DOWNLOAD: TikTok กำลังดาวน์โหลดจาก URL
- SEND_TO_USER_INBOX: ส่งไป inbox แล้ว (สำหรับ inbox mode)
- PUBLISH_COMPLETE: โพสต์สำเร็จ
- FAILED: ล้มเหลว (ดู fail_reason)

Args:
  - publish_id (string): Publish ID ที่ได้จากการโพสต์

Returns:
  { "status": string, "fail_reason": string? }`,
    inputSchema: CheckStatusSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      const result = await tiktokApiRequest<TikTokStatusResponse>(
        "/post/publish/status/fetch/",
        "POST",
        { publish_id: params.publish_id }
      );

      if (result.error && result.error.code !== "ok") {
        return {
          content: [{
            type: "text" as const,
            text: `TikTok API Error [${result.error.code}]: ${result.error.message}`
          }]
        };
      }

      const status = result.data.status;
      const failReason = result.data.fail_reason;
      const postIds = result.data.publicaly_available_post_id;

      const statusEmoji: Record<string, string> = {
        "PROCESSING_UPLOAD": "⏳",
        "PROCESSING_DOWNLOAD": "⏳",
        "SEND_TO_USER_INBOX": "📥",
        "PUBLISH_COMPLETE": "✅",
        "FAILED": "❌"
      };

      const statusText: Record<string, string> = {
        "PROCESSING_UPLOAD": "กำลังอัพโหลด...",
        "PROCESSING_DOWNLOAD": "TikTok กำลังดาวน์โหลดไฟล์...",
        "SEND_TO_USER_INBOX": "ส่งไป inbox เรียบร้อย (รอ publish จาก app)",
        "PUBLISH_COMPLETE": "โพสต์สำเร็จ!",
        "FAILED": "โพสต์ล้มเหลว"
      };

      const emoji = statusEmoji[status] || "❓";
      const text = statusText[status] || status;

      let output = `${emoji} ${text}\n\nPublish ID: ${params.publish_id}\nStatus: ${status}`;

      if (failReason) {
        output += `\nสาเหตุ: ${failReason}`;
      }

      if (postIds && postIds.length > 0) {
        output += `\nPost ID(s): ${postIds.join(", ")}`;
        output += `\nURL: https://www.tiktok.com/@me/video/${postIds[0]}`;
      }

      return {
        content: [{
          type: "text" as const,
          text: output
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleTiktokError(error)
        }]
      };
    }
  }
);

// --- Tool 4: Get Creator Info ---
server.registerTool(
  "tiktok_get_creator_info",
  {
    title: "Get TikTok Creator Information",
    description: `ดึงข้อมูล TikTok Creator ที่เชื่อมต่ออยู่

ข้อมูลที่ได้:
- ชื่อผู้ใช้ และรูป avatar
- Privacy level options ที่ใช้ได้
- สถานะ comment/duet/stitch
- ความยาววิดีโอสูงสุดที่โพสต์ได้

ใช้เพื่อ:
- ตรวจสอบว่า token เชื่อมต่อถูกต้อง
- ดูว่า privacy level ไหนใช้ได้บ้าง (ขึ้นอยู่กับ audit status)

Returns:
  Creator information object`,
    inputSchema: GetCreatorInfoSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  async () => {
    try {
      const result = await tiktokApiRequest<TikTokCreatorInfoResponse>(
        "/post/publish/creator_info/query/",
        "GET"
      );

      if (result.error && result.error.code !== "ok") {
        return {
          content: [{
            type: "text" as const,
            text: `TikTok API Error [${result.error.code}]: ${result.error.message}`
          }]
        };
      }

      const info = result.data;

      const lines = [
        "📊 TikTok Creator Info:",
        "",
        `• Username: @${info.creator_username}`,
        `• Nickname: ${info.creator_nickname}`,
        `• Privacy Options: ${info.privacy_level_options.join(", ")}`,
        `• Comment Disabled: ${info.comment_disabled}`,
        `• Duet Disabled: ${info.duet_disabled}`,
        `• Stitch Disabled: ${info.stitch_disabled}`,
        `• Max Video Duration: ${info.max_video_post_duration_sec}s`,
      ];

      if (info.creator_avatar_url) {
        lines.push(`• Avatar: ${info.creator_avatar_url}`);
      }

      // Check audit status based on available privacy levels
      if (info.privacy_level_options.includes("PUBLIC_TO_EVERYONE")) {
        lines.push("", "✅ App ผ่าน audit แล้ว — โพสต์สาธารณะได้");
      } else {
        lines.push("", "⚠️ App ยังไม่ผ่าน audit — โพสต์ได้เฉพาะ SELF_ONLY");
      }

      return {
        content: [{
          type: "text" as const,
          text: lines.join("\n")
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleTiktokError(error)
        }]
      };
    }
  }
);

// ============================================================
// Run Server
// ============================================================

async function main(): Promise<void> {
  const token = process.env.TIKTOK_ACCESS_TOKEN;

  if (!token) {
    console.error("⚠️  WARNING: TIKTOK_ACCESS_TOKEN is not set.");
    console.error("   Set it before using any tools.");
    console.error("   Get one from: https://developers.tiktok.com/");
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🚀 TikTok Content Posting MCP Server running via stdio");
  console.error(`   API Version: ${TIKTOK_API_VERSION}`);
  console.error(`   Token: ${token ? "configured" : "(not set)"}`);
}

main().catch((error: unknown) => {
  console.error("Server error:", error);
  process.exit(1);
});
