#!/usr/bin/env node
/**
 * Facebook Pages MCP Server
 *
 * Provides tools to publish posts, photos, and links to Facebook Pages
 * via the Facebook Graph API. Designed for KikiTrades content automation.
 *
 * Required environment variables:
 * - FB_PAGE_ACCESS_TOKEN: Long-lived Page Access Token
 * - FB_PAGE_ID: Facebook Page ID
 *
 * Optional:
 * - FB_API_VERSION: Graph API version (default: v22.0)
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import axios, { AxiosError } from "axios";

// ============================================================
// Constants
// ============================================================

const FB_API_VERSION = process.env.FB_API_VERSION || "v22.0";
const FB_BASE_URL = `https://graph.facebook.com/${FB_API_VERSION}`;
const CHARACTER_LIMIT = 25000;

// ============================================================
// Types
// ============================================================

interface FacebookPostResponse {
  id: string;
  post_id?: string;
}

interface FacebookPhotoResponse {
  id: string;
  post_id: string;
}

interface FacebookPageInfo {
  id: string;
  name: string;
  category?: string;
  fan_count?: number;
  followers_count?: number;
}

interface FacebookPostData {
  id: string;
  message?: string;
  created_time: string;
  permalink_url?: string;
  shares?: { count: number };
  likes?: { summary: { total_count: number } };
  comments?: { summary: { total_count: number } };
}

// ============================================================
// Configuration Helpers
// ============================================================

function getPageAccessToken(): string {
  const token = process.env.FB_PAGE_ACCESS_TOKEN;
  if (!token) {
    throw new Error(
      "FB_PAGE_ACCESS_TOKEN environment variable is required. " +
      "Get one from: https://developers.facebook.com/tools/explorer/"
    );
  }
  return token;
}

function getPageId(): string {
  const pageId = process.env.FB_PAGE_ID;
  if (!pageId) {
    throw new Error(
      "FB_PAGE_ID environment variable is required. " +
      "Find your Page ID in Facebook Page Settings → About."
    );
  }
  return pageId;
}

// ============================================================
// API Client
// ============================================================

async function fbApiRequest<T>(
  endpoint: string,
  method: "GET" | "POST" | "DELETE" = "GET",
  data?: Record<string, unknown>,
  params?: Record<string, unknown>
): Promise<T> {
  const token = getPageAccessToken();

  try {
    const response = await axios({
      method,
      url: `${FB_BASE_URL}/${endpoint}`,
      data: method !== "GET" ? { ...data, access_token: token } : undefined,
      params: method === "GET" ? { ...params, access_token: token } : undefined,
      timeout: 30000,
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      }
    });
    return response.data as T;
  } catch (error) {
    throw error;
  }
}

function handleFbError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response) {
      const fbError = error.response.data?.error;
      if (fbError) {
        const code = fbError.code || "unknown";
        const subcode = fbError.error_subcode ? ` (subcode: ${fbError.error_subcode})` : "";
        const msg = fbError.message || "Unknown Facebook error";

        // Common error guidance
        let hint = "";
        switch (fbError.code) {
          case 190:
            hint = "\n→ Token หมดอายุแล้ว กรุณาสร้าง Page Access Token ใหม่";
            break;
          case 200:
            hint = "\n→ ไม่มีสิทธิ์ ตรวจสอบว่ามี permissions: pages_manage_posts, pages_read_engagement";
            break;
          case 100:
            hint = "\n→ Parameter ไม่ถูกต้อง ตรวจสอบ Page ID และข้อมูลที่ส่ง";
            break;
          case 368:
            hint = "\n→ Content ถูกบล็อกเนื่องจากนโยบาย Facebook ลองแก้ไขข้อความ";
            break;
          case 4:
            hint = "\n→ Rate limit exceeded รอสักครู่แล้วลองใหม่";
            break;
        }

        return `Facebook API Error [${code}${subcode}]: ${msg}${hint}`;
      }
      return `HTTP Error ${error.response.status}: ${JSON.stringify(error.response.data)}`;
    } else if (error.code === "ECONNABORTED") {
      return "Error: Request timeout — Facebook API ไม่ตอบกลับ ลองใหม่อีกครั้ง";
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

const PublishTextPostSchema = z.object({
  message: z.string()
    .min(1, "ข้อความต้องไม่ว่างเปล่า")
    .max(63206, "ข้อความเกินขีดจำกัด 63,206 ตัวอักษร")
    .describe("ข้อความที่จะโพสต์ รองรับ emoji และ hashtag"),
  link: z.string()
    .url("URL ไม่ถูกต้อง")
    .optional()
    .describe("URL ที่จะแนบไปกับโพสต์ (optional)"),
  published: z.boolean()
    .default(true)
    .describe("true = โพสต์ทันที, false = บันทึกเป็น draft"),
  scheduled_publish_time: z.number()
    .int()
    .optional()
    .describe("Unix timestamp สำหรับตั้งเวลาโพสต์ (10 นาที - 75 วันข้างหน้า). ถ้าใส่ค่านี้ published จะถูกตั้งเป็น false อัตโนมัติ")
}).strict();

const PublishPhotoPostSchema = z.object({
  photo_url: z.string()
    .url("URL รูปภาพไม่ถูกต้อง")
    .describe("URL ของรูปภาพที่จะโพสต์ (ต้องเป็น public URL)"),
  caption: z.string()
    .max(63206, "Caption เกินขีดจำกัด")
    .optional()
    .describe("ข้อความประกอบรูปภาพ (optional)"),
  published: z.boolean()
    .default(true)
    .describe("true = โพสต์ทันที, false = บันทึกเป็น draft")
}).strict();

const GetPageInfoSchema = z.object({
  fields: z.string()
    .default("id,name,category,fan_count,followers_count,link,about")
    .describe("Comma-separated fields to retrieve")
}).strict();

const GetRecentPostsSchema = z.object({
  limit: z.number()
    .int()
    .min(1)
    .max(100)
    .default(10)
    .describe("จำนวนโพสต์ที่ต้องการดู (1-100)"),
  fields: z.string()
    .default("id,message,created_time,permalink_url,shares,likes.summary(true),comments.summary(true)")
    .describe("Fields to retrieve per post")
}).strict();

const DeletePostSchema = z.object({
  post_id: z.string()
    .min(1, "ต้องระบุ Post ID")
    .describe("ID ของโพสต์ที่จะลบ (format: pageId_postId)")
}).strict();

// ============================================================
// MCP Server
// ============================================================

const server = new McpServer({
  name: "facebook-mcp-server",
  version: "1.0.0"
});

// --- Tool 1: Publish Text/Link Post ---
server.registerTool(
  "fb_publish_post",
  {
    title: "Publish Facebook Page Post",
    description: `โพสต์ข้อความหรือลิงก์ไปยัง Facebook Page

สามารถ:
- โพสต์ข้อความพร้อม emoji และ hashtag
- แนบลิงก์ในโพสต์
- ตั้งเวลาโพสต์ล่วงหน้า (scheduled post)
- บันทึกเป็น draft

Args:
  - message (string): ข้อความที่จะโพสต์
  - link (string, optional): URL ที่จะแนบ
  - published (boolean): โพสต์ทันที (true) หรือ draft (false)
  - scheduled_publish_time (number, optional): Unix timestamp ตั้งเวลาโพสต์

Returns:
  { "post_id": string, "status": string, "url": string }

Error Handling:
  - Token expired → แนะนำให้สร้าง token ใหม่
  - Permission denied → ตรวจสอบ pages_manage_posts permission
  - Content blocked → แก้ไขข้อความตามนโยบาย Facebook`,
    inputSchema: PublishTextPostSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      const pageId = getPageId();

      const postData: Record<string, unknown> = {
        message: params.message
      };

      if (params.link) {
        postData.link = params.link;
      }

      if (params.scheduled_publish_time) {
        postData.published = false;
        postData.scheduled_publish_time = params.scheduled_publish_time;
      } else {
        postData.published = params.published;
      }

      const result = await fbApiRequest<FacebookPostResponse>(
        `${pageId}/feed`,
        "POST",
        postData
      );

      const postId = result.id || result.post_id || "unknown";
      const isScheduled = !!params.scheduled_publish_time;
      const isDraft = !params.published && !isScheduled;

      const status = isScheduled
        ? "scheduled"
        : isDraft
          ? "draft"
          : "published";

      const output = {
        post_id: postId,
        status,
        url: `https://www.facebook.com/${postId.replace("_", "/posts/")}`,
        message_preview: params.message.substring(0, 100) + (params.message.length > 100 ? "..." : "")
      };

      const statusText = isScheduled
        ? "ตั้งเวลาโพสต์เรียบร้อย"
        : isDraft
          ? "บันทึก draft เรียบร้อย"
          : "โพสต์สำเร็จ";

      return {
        content: [{
          type: "text" as const,
          text: `✅ ${statusText}!\n\nPost ID: ${postId}\nStatus: ${status}\nURL: ${output.url}\nPreview: ${output.message_preview}`
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleFbError(error)
        }]
      };
    }
  }
);

// --- Tool 2: Publish Photo Post ---
server.registerTool(
  "fb_publish_photo",
  {
    title: "Publish Photo to Facebook Page",
    description: `โพสต์รูปภาพพร้อม caption ไปยัง Facebook Page

Args:
  - photo_url (string): URL ของรูปภาพ (ต้องเป็น public URL)
  - caption (string, optional): ข้อความประกอบรูป
  - published (boolean): โพสต์ทันที (true) หรือ draft (false)

Returns:
  { "photo_id": string, "post_id": string, "status": string }`,
    inputSchema: PublishPhotoPostSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      const pageId = getPageId();

      const postData: Record<string, unknown> = {
        url: params.photo_url,
        published: params.published
      };

      if (params.caption) {
        postData.message = params.caption;
      }

      const result = await fbApiRequest<FacebookPhotoResponse>(
        `${pageId}/photos`,
        "POST",
        postData
      );

      const output = {
        photo_id: result.id,
        post_id: result.post_id || result.id,
        status: params.published ? "published" : "draft"
      };

      return {
        content: [{
          type: "text" as const,
          text: `✅ โพสต์รูปภาพสำเร็จ!\n\nPhoto ID: ${output.photo_id}\nPost ID: ${output.post_id}\nStatus: ${output.status}`
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleFbError(error)
        }]
      };
    }
  }
);

// --- Tool 3: Get Page Info ---
server.registerTool(
  "fb_get_page_info",
  {
    title: "Get Facebook Page Information",
    description: `ดึงข้อมูล Facebook Page เช่น ชื่อ, หมวดหมู่, จำนวน followers

Args:
  - fields (string): Comma-separated fields (default: id,name,category,fan_count,followers_count,link,about)

Returns:
  Page information object with requested fields`,
    inputSchema: GetPageInfoSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      const pageId = getPageId();

      const result = await fbApiRequest<Record<string, unknown>>(
        pageId,
        "GET",
        undefined,
        { fields: params.fields }
      );

      const lines = ["📊 Facebook Page Info:", ""];
      for (const [key, value] of Object.entries(result)) {
        if (key === "id") continue;
        lines.push(`• ${key}: ${value}`);
      }
      lines.push(`• page_id: ${pageId}`);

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
          text: handleFbError(error)
        }]
      };
    }
  }
);

// --- Tool 4: Get Recent Posts ---
server.registerTool(
  "fb_get_recent_posts",
  {
    title: "Get Recent Facebook Page Posts",
    description: `ดึงโพสต์ล่าสุดจาก Facebook Page พร้อม engagement data (likes, comments, shares)

ใช้สำหรับ:
- ดู content ที่โพสต์ไปแล้ว
- ตรวจสอบ engagement
- วิเคราะห์ performance

Args:
  - limit (number): จำนวนโพสต์ (1-100, default: 10)
  - fields (string): Fields to retrieve per post

Returns:
  Array of recent posts with engagement metrics`,
    inputSchema: GetRecentPostsSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      const pageId = getPageId();

      const result = await fbApiRequest<{ data: FacebookPostData[] }>(
        `${pageId}/published_posts`,
        "GET",
        undefined,
        {
          limit: params.limit,
          fields: params.fields
        }
      );

      const posts = result.data || [];

      if (!posts.length) {
        return {
          content: [{
            type: "text" as const,
            text: "ไม่พบโพสต์ในหน้านี้"
          }]
        };
      }

      const lines = [`📋 โพสต์ล่าสุด ${posts.length} รายการ:`, ""];

      for (const post of posts) {
        const likes = post.likes?.summary?.total_count || 0;
        const comments = post.comments?.summary?.total_count || 0;
        const shares = post.shares?.count || 0;
        const preview = post.message
          ? post.message.substring(0, 80) + (post.message.length > 80 ? "..." : "")
          : "(ไม่มีข้อความ)";

        lines.push(`━━━━━━━━━━━━━━━━━━━━`);
        lines.push(`📝 ${preview}`);
        lines.push(`📅 ${post.created_time}`);
        lines.push(`👍 ${likes} likes | 💬 ${comments} comments | 🔄 ${shares} shares`);
        if (post.permalink_url) {
          lines.push(`🔗 ${post.permalink_url}`);
        }
        lines.push(`ID: ${post.id}`);
        lines.push("");
      }

      let text = lines.join("\n");
      if (text.length > CHARACTER_LIMIT) {
        text = text.substring(0, CHARACTER_LIMIT) + "\n\n[ข้อมูลถูกตัดเนื่องจากเกินขีดจำกัด ลอง limit น้อยลง]";
      }

      return {
        content: [{
          type: "text" as const,
          text
        }]
      };
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleFbError(error)
        }]
      };
    }
  }
);

// --- Tool 5: Delete Post ---
server.registerTool(
  "fb_delete_post",
  {
    title: "Delete Facebook Page Post",
    description: `ลบโพสต์จาก Facebook Page

⚠️ คำเตือน: การลบโพสต์ไม่สามารถกู้คืนได้

Args:
  - post_id (string): ID ของโพสต์ที่จะลบ (format: pageId_postId)

Returns:
  { "success": boolean, "deleted_post_id": string }`,
    inputSchema: DeletePostSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true
    }
  },
  async (params) => {
    try {
      const result = await fbApiRequest<{ success: boolean }>(
        params.post_id,
        "DELETE"
      );

      if (result.success) {
        return {
          content: [{
            type: "text" as const,
            text: `✅ ลบโพสต์สำเร็จ\n\nDeleted Post ID: ${params.post_id}`
          }]
        };
      } else {
        return {
          content: [{
            type: "text" as const,
            text: `❌ ไม่สามารถลบโพสต์ได้ — ตรวจสอบ Post ID: ${params.post_id}`
          }]
        };
      }
    } catch (error) {
      return {
        content: [{
          type: "text" as const,
          text: handleFbError(error)
        }]
      };
    }
  }
);

// ============================================================
// Run Server
// ============================================================

async function main(): Promise<void> {
  // Validate environment on startup
  const token = process.env.FB_PAGE_ACCESS_TOKEN;
  const pageId = process.env.FB_PAGE_ID;

  if (!token) {
    console.error("⚠️  WARNING: FB_PAGE_ACCESS_TOKEN is not set.");
    console.error("   Set it before using any tools.");
    console.error("   Get one from: https://developers.facebook.com/tools/explorer/");
  }

  if (!pageId) {
    console.error("⚠️  WARNING: FB_PAGE_ID is not set.");
    console.error("   Find your Page ID in Facebook Page Settings → About.");
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🚀 Facebook Pages MCP Server running via stdio");
  console.error(`   API Version: ${FB_API_VERSION}`);
  console.error(`   Page ID: ${pageId || "(not set)"}`);
}

main().catch((error: unknown) => {
  console.error("Server error:", error);
  process.exit(1);
});
