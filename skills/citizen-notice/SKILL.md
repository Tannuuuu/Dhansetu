---
name: citizen-notice
description: Draft one short SMS that tells a citizen why their DBT payment stopped and the single step that fixes it, in Odia, Hindi or English.
---

# Citizen notice

- One SMS per citizen, under 300 characters, in the citizen's preferred language.
- Say: the amount, why it failed, the one action to take, and that no fee is charged.
- Never ask for OTPs, PINs, Aadhaar numbers or bank details by SMS.
- Skip any citizen already notified in the last cycle (check Memory).
- Sending is `send_sms_batch`, an irreversible tool: it always waits for Tool Approval.
