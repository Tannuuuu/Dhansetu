# DhanSetu · the DBT Rescue Agent

**Team Sheeshmahal · Birla Institute of Technology, Mesra · Code Relay 5.0 · Web2 · Agentic AI & Automation (TrueFoundry × TrueForge)**

Every payment cycle, lakhs of Direct Benefit Transfer (DBT) payments (scholarships, PM-KISAN, pensions) bounce back because of an Aadhaar-seeding error, an old IFSC, a closed account or a name mismatch. A CAG audit found 6.67 lakh beneficiaries denied ₹153 crore because failed transactions were never corrected.

DhanSetu is a multi-agent workflow that wakes up after every DBT cycle, finds out why each payment failed, prepares the fix and **pauses for a district officer's approval before any money moves**. It ends with a morning report the officer can act on in under 2 minutes.

## Run it

No install, no keys, no build step.

```bash
cd dhansetu-prototype
python -m http.server 8765
# open http://localhost:8765
```

(Opening `index.html` directly also works.)

## What to try (the demo journey)

1. Press **Start run** (or `R`). Watch the 7-stage pipeline, the live agent trace and the sub-agents.
2. The agent **pauses** at the Tool Approval gate. Open each batch's evidence, approve it, and **co-sign** the batch over ₹5,00,000 as the second approver.
3. Open **Needs your judgement** and decide a few ambiguous name matches (failure mode F2). Each decision is saved to memory.
4. Press **Resume run**. Approved actions run with idempotency keys and the **morning report** opens.
5. Press **Run next cycle**: memory skips duplicate SMS and reuses your past decisions.
6. **Failure drills:** switch on **F1 · IFSC API goes down** (retries 3×, falls back to a cached master, marks rows "unverified", never auto-fixes them) or **F3 · Inject a duplicate row** (the sandbox reconciliation check fails and the run halts before approval, so nothing moves).
7. Switch to **50,000 · peak day** to see the same workflow at district peak load.

## The workflow

| # | Stage | Who | What happens |
|---|---|---|---|
| 1 | Trigger | Orchestrator | Nightly schedule or a new PFMS failure file → `pfms-mock.fetch_failure_file` |
| 2 | Ingest | Sandbox | The file is offloaded (Large Tool Results); the model only sees a summary |
| 3 | Classify | Classifier sub-agent | Skill `pfms-rejection-codes` maps each row to a root cause |
| 4 | Verify | Verifier sub-agent | `ifsc-lookup`, `npci-mapper`, Skill `name-match` (local model, PII stays on the machine) |
| 5 | Draft fix | Fixer sub-agent | Batches of fixes + Skill `citizen-notice` SMS; sandbox checks *failed = fixed + escalated* in rows and ₹ |
| 6 | **Approve** | **Officer** | **Tool Approval** on `re_queue_payment`, `update_bank_details`, `send_sms_batch`; > ₹5 lakh needs 2 approvers |
| 7 | Act + report | Orchestrator, Reporter | Approved tools run with idempotency keys; memory is updated; the 2-minute report is built |

### TrueForge capabilities used (6 of 6)

- **Tool Approval** (compulsory): stage 6, before every irreversible tool.
- **Sub-agents:** Classifier, Verifier, Fixer, Reporter, each with a defined hand-back.
- **Memory:** watch-listed bank branches (alert at 3 cycles in a row), officer decisions, citizens already notified. Persisted between runs.
- **Context engineering:** Large Tool Results for the failure file; the model sees summaries only.
- **MCP tools & Skills:** `pfms-mock`, `ifsc-lookup`, `npci-mapper`, `sms-notify`; Skills in [`skills/`](skills/).
- **Sandboxed code:** grouping, name scoring and the reconciliation check run as code, never as model arithmetic.

## What is real in this prototype, and what is simulated

Honest scope for Round 1:

- **Real:** the routing logic. That covers synthetic data generation (seeded, reproducible), root-cause classification, IFSC remap and fallback, Jaro-Winkler name matching with thresholds, batch drafting, the reconciliation check, the two-approver gate, idempotency keys, persistent memory (browser `localStorage`), the audit log and the report. All of it is in [`engine.js`](engine.js) and runs on every click.
- **Simulated:** the TrueForge harness, the LLM calls and the MCP servers. The trace shows the tool calls DhanSetu will make, but the browser runs the logic directly. External systems (PFMS, NPCI mapper, IFSC directory, SMS gateway) are mocks.
- **Round 2 plan (30 hours):** move `engine.js` logic into Python MCP servers (FastMCP) and the Skills above, run the agents on TrueForge with its native Tool Approval, sub-agents, memory and Daytona sandbox, and drive this UI through `@truefoundry/trueforge-sdk`.

## Data

**Synthetic only.** Every name, beneficiary ID, phone number, Aadhaar fragment and IFSC code is generated, and none refers to a real person or branch. No API keys are used or committed.

## Files

```
index.html     app shell
styles.css     design system (tokens, motion, components)
app.js         officer console: pipeline, trace, approvals drawer, report, memory and audit
engine.js      agent logic: data, sub-agents, checks, memory
skills/        SKILL.md files for pfms-rejection-codes, name-match, citizen-notice
```

## Design notes

The UI borrows patterns from products known for clarity: Vercel-style streaming logs for the agent trace, Linear-style density, quiet borders and keyboard shortcuts (`R`, `1`, `2`, `3`, `Esc`), and Stripe-style tabular figures for money. The palette uses one accent for action (crimson) and one for structure (navy). Motion is only used to explain a state change: ease-out on enter, 120 / 240 / 420 ms tiers, staggered lists, count-up figures and a drawer for the approval step. `prefers-reduced-motion` is respected.
