# คู่มือตั้งค่า TikTok MCP Server (ภาษาไทย)

## สิ่งที่ต้องมี

- TikTok Account (Creator หรือ Business)
- TikTok Developer Account: https://developers.tiktok.com/
- Node.js 18+

---

## ขั้นตอนที่ 1: สร้าง TikTok App

1. ไปที่ https://developers.tiktok.com/ → Login
2. กด **Manage apps** → **Create app**
3. เลือก **Configure for a custom use case**
4. ใส่ข้อมูล App:
   - App name: `KikiTrades Publisher`
   - Description: `Content publishing automation`

---

## ขั้นตอนที่ 2: ขอ Scopes

ใน App Settings → **Add products** → เลือก **Content Posting API**

Scopes ที่ต้องการ:
- `video.publish` — โพสต์วิดีโอ
- `video.upload` — อัพโหลดวิดีโอ

---

## ขั้นตอนที่ 3: ได้ Access Token

### วิธี A: ผ่าน Sandbox (ทดสอบ)

1. ใน App Dashboard → **Sandbox**
2. กด **Generate token** → จะได้ Access Token สำหรับทดสอบ

### วิธี B: ผ่าน OAuth (production)

1. สร้าง Authorization URL:
   ```
   https://www.tiktok.com/v2/auth/authorize/?client_key=YOUR_CLIENT_KEY&scope=video.publish,video.upload&response_type=code&redirect_uri=YOUR_REDIRECT_URI
   ```

2. User authorize → ได้ authorization code

3. แลก code เป็น Access Token:
   ```bash
   curl -X POST https://open.tiktokapis.com/v2/oauth/token/ \
     -H "Content-Type: application/x-www-form-urlencoded" \
     -d "client_key=YOUR_CLIENT_KEY" \
     -d "client_secret=YOUR_CLIENT_SECRET" \
     -d "code=AUTH_CODE" \
     -d "grant_type=authorization_code" \
     -d "redirect_uri=YOUR_REDIRECT_URI"
   ```

4. จะได้: `access_token`, `refresh_token`, `open_id`

---

## ขั้นตอนที่ 4: ตั้งค่า MCP Server

### สำหรับ Claude Code CLI

เพิ่มใน `.claude/settings.local.json` ของโปรเจค:

```json
{
  "mcpServers": {
    "tiktok": {
      "command": "node",
      "args": ["C:/Users/man/Desktop/agent team/tiktok-mcp-server/dist/index.js"],
      "env": {
        "TIKTOK_ACCESS_TOKEN": "YOUR_ACCESS_TOKEN_HERE"
      }
    }
  }
}
```

### สำหรับ Claude Desktop

เพิ่มใน `%APPDATA%/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "tiktok": {
      "command": "node",
      "args": ["C:/Users/man/Desktop/agent team/tiktok-mcp-server/dist/index.js"],
      "env": {
        "TIKTOK_ACCESS_TOKEN": "YOUR_ACCESS_TOKEN_HERE"
      }
    }
  }
}
```

---

## ขั้นตอนที่ 5: Build และทดสอบ

```bash
cd "C:/Users/man/Desktop/agent team/tiktok-mcp-server"
npm install
npm run build
```

ทดสอบใน Claude Code:
- `tiktok_get_creator_info` — ดูว่า token ใช้งานได้
- `tiktok_publish_photo` — ลองโพสต์รูปทดสอบ (SELF_ONLY)

---

## หมายเหตุสำคัญ

### เรื่อง Audit Status

- App ที่**ยังไม่ผ่าน audit** → โพสต์ได้เฉพาะ `SELF_ONLY` (ตัวเองเห็นคนเดียว)
- App ที่**ผ่าน audit แล้ว** → โพสต์ `PUBLIC_TO_EVERYONE` ได้
- ยื่น audit ได้ที่ TikTok Developer Portal → App Review

### Rate Limits

- 6 requests/นาที ต่อ access token
- ~15 โพสต์/วัน ต่อ creator account

### Token Expiry

- Access Token มีอายุจำกัด (ปกติ 24 ชม.)
- ใช้ Refresh Token ต่ออายุ
- ควรตั้ง cron job ต่ออายุ token อัตโนมัติ

---

## Tools ที่มี (4 tools)

| Tool | หน้าที่ |
|------|---------|
| `tiktok_publish_video` | โพสต์วิดีโอจาก URL |
| `tiktok_publish_photo` | โพสต์รูปภาพ carousel (1-35 รูป) |
| `tiktok_check_status` | เช็คสถานะการโพสต์ |
| `tiktok_get_creator_info` | ดูข้อมูล creator + privacy options |
