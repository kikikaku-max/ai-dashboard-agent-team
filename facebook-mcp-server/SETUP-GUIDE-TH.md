# 🔌 Facebook Pages MCP Server — คู่มือตั้งค่า

## สิ่งที่ต้องเตรียม

1. **Facebook Page** ที่คุณเป็น Admin
2. **Facebook Developer Account** (ฟรี)
3. **Node.js** เวอร์ชัน 18 ขึ้นไป

---

## ขั้นตอนที่ 1: สร้าง Facebook App

1. ไปที่ https://developers.facebook.com
2. กด **"My Apps"** → **"Create App"**
3. เลือก **"Business"** type
4. ตั้งชื่อ app เช่น "KikiTrades Auto Post"
5. กด **Create App**

## ขั้นตอนที่ 2: เพิ่ม Permissions

1. ในหน้า App Dashboard ไปที่ **"App Review"** → **"Permissions and Features"**
2. ขอ permissions เหล่านี้:
   - `pages_manage_posts` — สำหรับโพสต์
   - `pages_read_engagement` — สำหรับอ่านข้อมูล engagement
   - `pages_read_user_content` — สำหรับอ่านโพสต์
3. สำหรับ testing: ไม่ต้อง submit review ก็ใช้ได้กับ Page ของตัวเอง

## ขั้นตอนที่ 3: สร้าง Page Access Token

### วิธีง่ายที่สุด — ใช้ Graph API Explorer

1. ไปที่ https://developers.facebook.com/tools/explorer/
2. เลือก App ที่สร้างไว้
3. กด **"Get User Access Token"**
4. เลือก permissions: `pages_manage_posts`, `pages_read_engagement`
5. กด **"Generate Access Token"** → Login
6. เปลี่ยน dropdown จาก "User Token" เป็น **Page ของคุณ**
7. Copy **Page Access Token** ไว้

### ⚠️ Token หมดอายุ!

Token จาก Explorer มีอายุ ~1 ชั่วโมง สำหรับ token ถาวร:

1. ได้ Short-lived User Token มาแล้ว
2. แลกเป็น Long-lived User Token:
   ```
   GET https://graph.facebook.com/v22.0/oauth/access_token?
     grant_type=fb_exchange_token&
     client_id={APP_ID}&
     client_secret={APP_SECRET}&
     fb_exchange_token={SHORT_LIVED_TOKEN}
   ```
3. ใช้ Long-lived User Token ดึง Page Token:
   ```
   GET https://graph.facebook.com/v22.0/me/accounts?access_token={LONG_LIVED_USER_TOKEN}
   ```
4. Page Token ที่ได้จาก Long-lived User Token จะเป็น **Never-expiring Page Token**

## ขั้นตอนที่ 4: หา Page ID

1. ไปที่ Facebook Page ของคุณ
2. กด **"About"** หรือ **"เกี่ยวกับ"**
3. เลื่อนลงจะเห็น **Page ID** (ตัวเลขยาวๆ)
4. หรือใช้ Graph API Explorer: `GET /me/accounts` จะเห็น Page ID

## ขั้นตอนที่ 5: ตั้งค่า MCP Server ใน Claude Desktop

เปิดไฟล์ Claude Desktop config:
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`
- **Mac**: `~/Library/Application Support/Claude/claude_desktop_config.json`

เพิ่มใน `mcpServers`:

```json
{
  "mcpServers": {
    "facebook": {
      "command": "node",
      "args": ["C:/path/to/facebook-mcp-server/dist/index.js"],
      "env": {
        "FB_PAGE_ACCESS_TOKEN": "ใส่_PAGE_ACCESS_TOKEN_ที่ได้จากขั้นตอน3",
        "FB_PAGE_ID": "ใส่_PAGE_ID_ที่ได้จากขั้นตอน4"
      }
    }
  }
}
```

⚠️ เปลี่ยน path ให้ตรงกับตำแหน่งที่เก็บไฟล์ของคุณ

## ขั้นตอนที่ 6: Restart Claude Desktop

ปิดแล้วเปิด Claude Desktop ใหม่ จะเห็น tools ใหม่ 5 ตัว:

| Tool | หน้าที่ |
|------|---------|
| `fb_publish_post` | โพสต์ข้อความ/ลิงก์ + ตั้งเวลาได้ |
| `fb_publish_photo` | โพสต์รูปภาพพร้อม caption |
| `fb_get_page_info` | ดูข้อมูล Page (followers, etc.) |
| `fb_get_recent_posts` | ดูโพสต์ล่าสุดพร้อม engagement |
| `fb_delete_post` | ลบโพสต์ |

---

## ทดสอบ

ลอง chat กับ Claude:
```
"โพสต์ข้อความว่า 'ทดสอบระบบ Auto Post 🚀' ไปที่ Facebook Page ของฉัน"
```

Claude จะใช้ `fb_publish_post` โพสต์ให้อัตโนมัติ!

---

## Troubleshooting

| ปัญหา | วิธีแก้ |
|--------|---------|
| Token expired | สร้าง token ใหม่ตามขั้นตอนที่ 3 |
| Permission denied | ตรวจสอบว่าเลือก permissions ครบ |
| Page not found | ตรวจสอบ FB_PAGE_ID ว่าถูกต้อง |
| Server ไม่ขึ้น | ตรวจสอบ path ในไฟล์ config |
