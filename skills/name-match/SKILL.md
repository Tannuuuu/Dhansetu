---
name: name-match
description: Decide whether a scheme-record name and a bank-record name belong to the same person. Use for NAME_MISMATCH rows. Runs on a local model so personal data stays on the machine.
---

# Name match

1. Normalise both names: lowercase, drop dots, expand `Md` / `Mohd` → `Mohammed`, `Sk` → `Sheikh`, collapse spaces.
2. Score with Jaro-Winkler on the normalised strings.
3. Route:
   - **≥ 0.92**: spelling variant. Propose `update_bank_details` + `re_queue_payment`.
   - **0.70 – 0.92**: ambiguous. Build a side-by-side evidence card (Aadhaar last 4, district, scheme ID) and send it to the officer's "Needs your judgement" queue. Never decide alone.
   - **< 0.70**: possible wrong account. Escalate.
4. Before scoring, check Memory for a past officer decision on the same pair and reuse it.
