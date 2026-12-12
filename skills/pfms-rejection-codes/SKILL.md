---
name: pfms-rejection-codes
description: Map a failed DBT transaction's rejection reason to a root cause and the documented remedy. Use when classifying rows from a PFMS failure file.
---

# PFMS rejection codes

Classify every failed row into exactly one family. Hand back `{row_id, cause, confidence}`.

| Family | Typical bank / NPCI reason | Remedy the agent may propose |
|---|---|---|
| AADHAAR_NOT_SEEDED | Aadhaar not mapped to any account | If the NPCI mapper shows an active mapped account: re-send through the Aadhaar Payment Bridge. Otherwise: SMS the citizen to seed Aadhaar. |
| INVALID_IFSC | IFSC not found / branch merged | If the old IFSC belongs to a merged bank and the new IFSC is verified: update and re-send. If malformed: escalate. Never guess. |
| ACCOUNT_CLOSED | Account closed | SMS the citizen to share an active account. |
| NAME_MISMATCH | Beneficiary name differs from account holder | Run the `name-match` skill. ≥ 0.92 align and re-send; 0.70–0.92 officer judgement; < 0.70 escalate. |
| ACCOUNT_FROZEN | Frozen / dormant / KYC pending | SMS the citizen to complete re-KYC. |
| NPCI_INACTIVE | Mapper entry inactive | SMS the citizen to re-seed Aadhaar. |

## Rules
- Every remedy that moves money or changes bank details is an irreversible tool and must go through Tool Approval.
- Do the counting in the sandbox, never in the model.
