@echo off
REM KikiTrades Auto-Publisher — รันผ่าน Windows Task Scheduler
REM ตั้ง Task Scheduler:
REM   schtasks /create /tn "KikiTrades AutoPublish" /tr "C:\Users\man\Desktop\agent team\auto-publish.bat" /sc hourly /mo 1 /f

REM === ตั้ง Token ตรงนี้ ===
set FB_PAGE_ACCESS_TOKEN=EAATPyG1tnM4BQ4jrvjC9OscDZC5JC2fQZAqQmaZCTtKpF2xRXcXvjS4cCb2rI8pCusjinbYFoHw6z1BMqL7gyO6BcezeGLFtbW8J2ucGQmRbCKf6raL5ynJZBjSrkv74g2zmOkSgiRXOM1Wo06inrWvuZCZBpQp6o1OWzGYT0EkdACCBaIR5fSqkGHicAQ8BX20Y1ZCSolYLYS81WEG0usMa8vx
set FB_PAGE_ID=733059886555556

cd /d "C:\Users\man\Desktop\agent team"
node auto-publisher.mjs >> auto-publish-log.txt 2>&1
