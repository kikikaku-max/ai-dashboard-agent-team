# KikiTrades — Auto Content Pipeline

โปรเจคนี้คือระบบสร้างและโพสต์คอนเทนต์ Forex Education อัตโนมัติสำหรับ KikiTrades

## MCP Servers

- **facebook-mcp-server** — โพสต์ลง Facebook Page (tools: `fb_publish_post`, `fb_publish_photo`, `fb_get_page_info`, `fb_get_recent_posts`, `fb_delete_post`)
- **tiktok-mcp-server** — โพสต์ลง TikTok (tools: `tiktok_publish_video`, `tiktok_publish_photo`, `tiktok_check_status`, `tiktok_get_creator_info`)

## Plugins

- `kikitrades-content-researcher.plugin` — วิจัยเทรนด์ตลาด
- `kikitrades-content-writer.plugin` — เขียนคอนเทนต์
- `kikitrades-visual-designer.plugin` — ออกแบบภาพ
- `kikitrades-content-analyst.plugin` — วิเคราะห์ performance
- `kikitrades-publisher.plugin` — เตรียมและโพสต์คอนเทนต์

---

## Daily Content Pipeline

เมื่อได้รับคำสั่ง "run daily content pipeline" หรือรันจาก scheduled task ให้ทำตามขั้นตอนนี้:

### Step 1: Research Trending Topics

ค้นหาข่าว Forex/ตลาดเงินที่ hot วันนี้:

**Search queries ที่ต้องใช้:**
- `"forex news today"` + `"forex market analysis today"`
- `"ข่าว forex วันนี้"` + `"วิเคราะห์ตลาด forex"`
- `"economic calendar today forex"`
- `"gold price today"` + `"oil price today"`

**สิ่งที่ต้องหา:**
- การประชุม Central Bank (FOMC, ECB, BOJ, BOE)
- ตัวเลขเศรษฐกิจสำคัญ (NFP, CPI, PPI, GDP, PMI, Core PCE)
- เหตุการณ์ Geopolitical (สงคราม, sanctions, การเลือกตั้ง)
- Price moves สำคัญ (Gold ทำ ATH, Oil spike, USD index move)
- Forex pair moves ที่น่าสนใจ (EUR/USD, USD/JPY, GBP/USD)

### Step 2: Score & Select Topic

ให้คะแนนแต่ละหัวข้อ (1-5 ต่อเกณฑ์, รวม 25):

| เกณฑ์ | คำอธิบาย |
|-------|---------|
| Search Demand | คนค้นหาเรื่องนี้มากแค่ไหนตอนนี้ |
| Competition | channel ไทยมีคนทำเรื่องนี้น้อยแค่ไหน |
| KikiTrades Fit | ตรงกับ brand education + practical ของ KikiTrades |
| Evergreen | หลักการสอนใช้ซ้ำได้ไหม |
| Monetization | เชื่อมกับ broker affiliate / EA / course ได้ไหม |

**กฎ:**
- เลือกหัวข้อที่คะแนนสูงสุด
- เช็ค `publishing-log.md` — ห้ามซ้ำกับ 7 วันล่าสุด
- ถ้าไม่มีหัวข้อ trending ที่ดี (คะแนน < 15/25) → ใช้ evergreen topic:
  - "วิธีตั้ง Stop Loss ที่ถูกต้อง"
  - "Risk:Reward Ratio อธิบายง่ายๆ"
  - "5 ผิดพลาดที่เทรดเดอร์มือใหม่ทำ"
  - "วิธีอ่าน Candlestick Pattern เบื้องต้น"
  - "Position Sizing คืออะไร ทำไมสำคัญ"
  - "วิธีเลือก Broker สำหรับมือใหม่"

### Step 3: Generate Content

#### Facebook Post (ภาษาไทย)
- **สไตล์:** สอน + practical, เหมือนคุยกับเพื่อน, ไม่เป็นทางการเกินไป
- **โครงสร้าง:**
  1. Hook — คำถามหรือข้อเท็จจริงที่น่าสนใจ (1-2 บรรทัด)
  2. Context — อธิบายว่าเกิดอะไรขึ้น ทำไมสำคัญ (3-5 บรรทัด)
  3. Key Points — จุดสำคัญแบบ numbered list พร้อม emoji (3-5 ข้อ)
  4. Action Items — สิ่งที่เทรดเดอร์ควรทำ (3-5 ข้อ)
  5. Risk Disclaimer — ⚠️ การเทรด Forex มีความเสี่ยง อาจขาดทุนได้ ควรศึกษาให้ดีก่อนลงทุนด้วยเงินจริง
  6. CTA — ถามความเห็น + ชวน engage (1 บรรทัด)
  7. Hashtags — #KikiTrades #สอนเทรด #ForexEducation #ForexTH + hashtags เฉพาะหัวข้อ

- **ตัวอย่าง style:** ดูไฟล์ `ready-fb-post-fomc.txt`
- **ใช้:** จุดขั้น `.` เพื่อเว้นบรรทัดใน Facebook
- **ความยาว:** 800-1500 ตัวอักษร

#### TikTok Caption
- **สไตล์:** สั้นกว่า Facebook, casual มากกว่า, เน้น hook แรง
- **ความยาว:** 300-800 ตัวอักษร (max 2200)
- **โครงสร้าง:**
  1. Hook — 1 บรรทัดจับใจ
  2. Key insight — 2-3 บรรทัด
  3. CTA — "Follow @KikiTrades เพื่อเรียนรู้ Forex ทุกวัน"
  4. Hashtags — #KikiTrades #forex #สอนเทรด #fyp #foryou #trading + hashtags เฉพาะหัวข้อ

### Step 3.5: Generate Cover Image (Canva)

ก่อนโพสต์ ให้สร้างรูปประกอบผ่าน Canva MCP:

1. **สร้าง design ใหม่:**
   ```
   mcp__claude_ai_Canva__generate-design(
     prompt: "Facebook post cover image for Forex education article about <หัวข้อ>.
              Style: modern, professional, dark blue/gold theme.
              Include: KikiTrades branding, key stat or hook text in Thai.
              Size: 1200x630px (Facebook optimal)"
   )
   ```

2. **Export รูป:**
   ```
   mcp__claude_ai_Canva__export-design(design_id: <id>, format: "png")
   ```
   - เก็บ export URL สำหรับใช้กับ `fb_publish_photo`

3. **สำหรับ TikTok:** ใช้ size 1080x1920 (9:16 portrait)

4. **Brand Guidelines สำหรับ Canva:**
   - สีหลัก: Dark Blue (#1a237e) + Gold (#ffd700)
   - Font: สะอาด อ่านง่าย
   - ต้องมี "KikiTrades" อยู่ในรูปเสมอ
   - ใส่ hook text (1-2 บรรทัด) จาก content
   - ห้ามใส่ราคาหรือ signal ในรูป

### Step 4: Publish

1. **Facebook (มีรูป — แนะนำ):**
   ```
   fb_publish_photo(photo_url: <canva_export_url>, caption: <facebook_post_content>)
   ```
   - ถ้าไม่มีรูป fallback เป็น text:
   ```
   fb_publish_post(message: <facebook_post_content>)
   ```
   - ถ้าสำเร็จ → จด Post ID และ URL

2. **TikTok:**
   ```
   tiktok_publish_photo(photo_urls: [<canva_export_url>], caption: <tiktok_caption>, privacy_level: "SELF_ONLY")
   ```
   - หรือ `tiktok_publish_video` ถ้ามี video URL
   - ถ้าสำเร็จ → จด Publish ID
   - เช็คสถานะ: `tiktok_check_status(publish_id: <id>)`

3. **ถ้า platform ใด fail → log failure แต่ไม่หยุด ทำ platform อื่นต่อ**

### Step 5: Log Results

เพิ่มแถวใน `publishing-log.md`:

```
| <วันที่ เวลา> | Facebook | <หัวข้อ> | Post | ✅ Published | <URL> | Auto | <หมายเหตุ> |
| <วันที่ เวลา> | TikTok | <หัวข้อ> | Photo | ✅ Published | — | Auto | publish_id: <id> |
```

---

## Content Rules (กฎเนื้อหา)

1. **ทุกโพสต์ต้องมี risk disclaimer** — ⚠️ การเทรด Forex มีความเสี่ยง อาจขาดทุนได้ ควรศึกษาให้ดีก่อนลงทุนด้วยเงินจริง
2. **ห้ามให้ signal** — ห้ามบอกว่า "ซื้อ" หรือ "ขาย" ต้องเป็น education เท่านั้น
3. **ห้าม predict ราคา** — บอกได้แค่ "ถ้า...จะ..." (scenario analysis) ห้ามบอกว่า "จะขึ้นแน่นอน"
4. **ต้องมี hashtag #KikiTrades** ทุกโพสต์
5. **ภาษาไทย** เป็นหลัก ใส่ศัพท์อังกฤษได้ตามความเหมาะสม
6. **เน้น education** — สอนหลักการ, สอนวิธีคิด, ไม่ใช่แค่สรุปข่าว

---

## File Structure

```
agent team/
├── CLAUDE.md                  ← ไฟล์นี้
├── facebook-mcp-server/       ← MCP server สำหรับ Facebook
├── tiktok-mcp-server/         ← MCP server สำหรับ TikTok
├── *.plugin                   ← Claude plugins (5 ตัว)
├── publishing-log.md          ← บันทึกการโพสต์
├── auto-publisher.mjs         ← Auto-publish script (Node.js)
├── auto-publish.bat           ← Batch file สำหรับ Task Scheduler
├── trend-report-*.md          ← รายงานเทรนด์รายสัปดาห์
├── ready-*.txt                ← โพสต์ที่เตรียมไว้พร้อมใช้
└── content-pack-*/            ← ชุดคอนเทนต์ที่สร้างไว้
```
