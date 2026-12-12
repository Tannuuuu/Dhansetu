<div align="center">

# 🪙 DhanSetu
### *The DBT Rescue Agent. Every stuck rupee, back on its way.*

![Track](https://img.shields.io/badge/Code_Relay_5.0-Agentic_AI_%26_Automation-A3122A?style=for-the-badge)
![TrueForge](https://img.shields.io/badge/TrueForge-6%2F6_capabilities-30436B?style=for-the-badge)
![Human in the loop](https://img.shields.io/badge/Human--in--the--loop-every_rupee-6B0F25?style=for-the-badge)

![No build](https://img.shields.io/badge/build-none-1C2238?style=flat-square)
![No keys](https://img.shields.io/badge/API_keys-zero-1C2238?style=flat-square)
![Data](https://img.shields.io/badge/data-100%25_synthetic-1C2238?style=flat-square)
![Stack](https://img.shields.io/badge/vanilla-HTML_·_CSS_·_JS-1C2238?style=flat-square)
[![Live on Vercel](https://img.shields.io/badge/live-dhansetu--drab.vercel.app-000000?style=flat-square&logo=vercel)](https://dhansetu-drab.vercel.app)

### 🌐 [**Try it live → dhansetu-drab.vercel.app**](https://dhansetu-drab.vercel.app)

**[▶️ Watch the 2:42 demo](https://drive.google.com/drive/folders/1SEte0RDj9odj1Be4L1eQqdp7opGH-vRl?usp=sharing)** · **[🚀 Run it in 10 seconds](#-run-it-in-10-seconds)** · **[🧠 Architecture](#-architecture)** · **[🛡️ Failure drills](#%EF%B8%8F-failure-drills-we-break-it-on-purpose)**

<img src="docs/console.jpg" alt="DhanSetu run console mid-run" width="900">

</div>

---

## 💸 The problem, in one breath

Every month the government sends scholarships, PM-KISAN instalments and pensions straight into citizens' bank accounts. **Lakhs of them bounce back** because of an Aadhaar-seeding error, an old IFSC, a closed account or a misspelt name.

Today a district clerk downloads the failure file, checks every row by hand in Excel, phones the bank and re-uploads. It takes weeks. The citizen, often a student or an elderly pensioner on a basic phone, never learns why the money stopped.

<table>
<tr>
<td align="center" width="25%"><h2>₹153 Cr</h2>denied to <b>6.67 lakh</b> beneficiaries because failed DBT was never corrected<br><sub>CAG audit</sub></td>
<td align="center" width="25%"><h2>673 days</h2>the longest a failed transaction stayed pending<br><sub>CAG audit</sub></td>
<td align="center" width="25%"><h2>₹814 Cr</h2>across 42 lakh transactions not confirmed as delivered<br><sub>CAG audit</sub></td>
<td align="center" width="25%"><h2>&gt;50%</h2>of PM-KISAN failures trace back to Aadhaar mismatches<br><sub>Business Standard, 2025</sub></td>
</tr>
</table>

> 💡 **Our insight:** almost every failure maps to a known PFMS rejection code with a documented remedy. The work is rule-bound and repetitive, which is exactly what an agent should do, **as long as a human still signs off on every rupee that moves.**

---

## ✨ What DhanSetu does

| | |
|---|---|
| 🔍 **Investigates, not just alerts** | Every failed row gets a root cause, the evidence behind it and a ready-made fix. |
| ✋ **Never lets AI move money alone** | Every re-payment, bank-detail change and SMS batch stops at a TrueForge **Tool Approval** gate. Batches over ₹5 lakh need a **second approver**. |
| 🧠 **Gets smarter every cycle** | Memory remembers branches that keep failing, the officer's past decisions and citizens already told. |
| 📱 **Built for the last citizen** | Citizens get an SMS in Odia, Hindi or English telling them *why* the money stopped and what to do. |
| 🧾 **Audits everything** | Every step is traced, every payment carries an idempotency key, so nothing is ever paid twice. |
| ☕ **2-minute morning report** | The officer opens one page: what was recovered, what still needs a human, and which branch is broken. |

---

## 🧠 Architecture

### The 7-stage agent workflow

```mermaid
flowchart LR
    T(["⏰ 1 · Trigger<br/>2 AM schedule or<br/>new PFMS file"]) --> I["📥 2 · Ingest<br/>Sandbox loads 50k rows<br/>model sees a summary"]
    I --> C["🏷️ 3 · Classify<br/>Classifier sub-agent<br/>rejection code → cause"]
    C --> V["🔎 4 · Verify<br/>Verifier sub-agent<br/>IFSC · NPCI · name match"]
    V --> F["🛠️ 5 · Draft fix<br/>Fixer sub-agent<br/>batches + citizen SMS"]
    F --> R{"🧮 Reconciles?<br/>failed = fixed + escalated"}
    R -- "no" --> H(["🛑 HALT<br/>nothing moves"])
    R -- "yes" --> A{{"✋ 6 · APPROVE<br/>Officer · Tool Approval<br/>over ₹5 L needs co-sign"}}
    A -- "approved" --> X(["✅ 7 · Act + report<br/>idempotent re-queue<br/>SMS · morning report"])
    A -- "rejected" --> D(["🗑️ Dropped<br/>and logged"])
    X -. "🧠 memory: hot branches,<br/>past decisions" .-> C

    classDef gate fill:#A3122A,color:#fff,stroke:#6B0F25,stroke-width:2px
    classDef stop fill:#1C2238,color:#fff,stroke:#1C2238
    classDef ok fill:#30436B,color:#fff,stroke:#30436B
    class A gate
    class H,D stop
    class X ok
```

### The layered stack (read bottom to top)

```mermaid
flowchart TB
    subgraph UI["🖥️ INTERFACE"]
        direction LR
        U1["Officer console<br/>Next.js + trueforge-ui"] ~~~ U2["TrueForge chat<br/>for operators"] ~~~ U3["Citizen SMS<br/>Odia · Hindi · English"]
    end
    subgraph TF["⚙️ TRUEFORGE HARNESS"]
        direction LR
        O["Orchestrator"] ~~~ SA["4 sub-agents"] ~~~ TA["Tool Approval"] ~~~ M["Memory"] ~~~ CE["Compaction +<br/>Large Tool Results"] ~~~ TR["Tracing"]
    end
    subgraph TOOLS["🔌 MCP TOOLS & SKILLS"]
        direction LR
        P1["beneficiary-db"] ~~~ P2["pfms-mock"] ~~~ P3["ifsc-lookup"] ~~~ P4["sms-notify"] ~~~ K1["📘 pfms-rejection-codes"] ~~~ K2["📘 name-match"] ~~~ K3["📘 citizen-notice"]
    end
    subgraph DATA["🗄️ SANDBOX & DATA"]
        direction LR
        D1["Daytona sandbox<br/>pandas · rapidfuzz"] ~~~ D2["PostgreSQL<br/>synthetic beneficiaries"] ~~~ D3["Faker PFMS<br/>failure files"]
    end
    subgraph MODELS["🤖 MODELS"]
        direction LR
        L1["Fast open model<br/>planning · drafting"] ~~~ L2["Local Ollama model<br/>PII-touching name checks"] ~~~ L3["TrueForge routing<br/>20+ providers"]
    end
    MODELS --> DATA --> TOOLS --> TF --> UI
```

### Who talks to whom on a nightly run

```mermaid
sequenceDiagram
    autonumber
    participant S as ⏰ Scheduler
    participant O as 🎯 Orchestrator
    participant B as 📦 Sandbox
    participant C as 🏷️ Classifier
    participant V as 🔎 Verifier
    participant F as 🛠️ Fixer
    participant P as 👮 Officer
    participant R as 📝 Reporter

    S->>O: 02:00 IST · new failure file
    O->>B: pfms-mock.fetch_failure_file (Large Tool Result)
    B-->>O: 6-line summary, not 50k rows
    O->>C: spawn_subagent + Skill pfms-rejection-codes
    C-->>O: {row, cause, confidence} × 1,212
    O->>V: spawn_subagent + ifsc-lookup, npci-mapper, name-match
    V-->>O: 536 auto-fixable · 24 judgement · 106 escalated
    O->>F: spawn_subagent + Skill citizen-notice
    F-->>O: 4 batches + reconciliation ✅
    O->>P: ✋ Tool Approval: B1 ₹5,05,600 needs 2 approvers
    P-->>O: approve + co-sign B1, approve B2-B4, decide names
    O->>O: re_queue_payment with idempotency keys
    O->>R: build the 2-minute report
    R-->>P: ☕ ₹8.8 L recovered · 537 citizens · 1 systemic branch
```

---

## 🧩 TrueForge capabilities: 6 out of 6

| | Capability | Where it lives in DhanSetu | What breaks without it |
|---|---|---|---|
| ✋ | **Tool Approval** *(compulsory)* | Stage 6, before `re_queue_payment`, `update_bank_details`, `send_sms_batch` | A wrong fuzzy match sends a citizen's money to a stranger. Irreversible. |
| 👥 | **Sub-agents** | Classifier, Verifier, Fixer, Reporter, each with a typed hand-back | One agent juggling 50k rows and 4 tools mixes up beneficiaries. |
| 🧠 | **Memory** | Hot branches (alert at 3 cycles in a row), officer decisions, citizens already notified | The same broken branch is rediscovered every month; citizens get duplicate SMS. |
| 📐 | **Context engineering** | Large Tool Results for the failure file; the model sees summaries only | The context window overflows on the very first file. |
| 🔌 | **MCP tools & Skills** | 4 MCP servers + 3 Skills in [`skills/`](skills/) | The agent guesses causes instead of checking evidence. |
| 📦 | **Sandboxed code** | Grouping, Jaro-Winkler scoring and reconciliation run as code | LLM arithmetic on public money: unsafe and unverifiable. |

---

## 🛡️ Failure drills: we break it on purpose

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Running
    Running --> Degraded: F1 · IFSC API down
    Degraded --> Running: retry ×3, then cached master<br/>rows marked "unverified"
    Running --> Judgement: F2 · name score 0.70 to 0.92
    Judgement --> Running: officer decides<br/>saved to memory
    Running --> Halted: F3 · numbers do not add up
    Halted --> [*]: nothing queued<br/>nothing moves
    Running --> AwaitingApproval: reconciliation ✅
    AwaitingApproval --> Done: officer approves
    Done --> [*]
```

| Drill | How it fails | What the agent does | Safe state | How a human finds out |
|---|---|---|---|---|
| 🔌 **F1** | IFSC / NPCI API times out | Retries 3× with backoff, falls back to a cached master | Affected rows marked **unverified**, never auto-fixed | Amber card in the report with one-click re-check |
| 🪞 **F2** | "Md. Rafiq" vs "Mohammed Rafique" | Refuses to decide; builds a side-by-side evidence card | No bank detail changed, no money re-sent | "Needs your judgement" tab; decision remembered |
| 🧮 **F3** | A duplicate row breaks the totals | Sandbox reconciliation fails; run halts before approval | **Nothing queued, nothing moves** | Red banner + full trace for replay |

**Always-on guardrails:** 💰 ₹5 lakh per-batch cap needs a second approver · 🔑 idempotency key on every payment · 🧪 dry-run by default · 🔒 synthetic data only, no keys in the repo · 📜 every step traced.

---

## 📸 The demo journey in pictures

<table>
<tr>
<td width="33%"><img src="docs/approval.jpg" alt="Approval drawer"><br><b>✋ 1. The agent stops and asks.</b> Every batch shows its evidence, rupee total and idempotency key. B1 is over ₹5 lakh, so it needs a co-signer.</td>
<td width="33%"><img src="docs/report.jpg" alt="Run complete"><br><b>✅ 2. The run completes.</b> Approved fixes go out with idempotency keys, and the morning report opens.</td>
<td width="33%"><img src="docs/halt.jpg" alt="Halted run"><br><b>🛑 3. Failure drill F3.</b> One duplicate row and the reconciliation check fails. The run halts and not a single rupee moves.</td>
</tr>
</table>

---

## 🚀 Run it in 10 seconds

No install. No keys. No build step. Or skip all of this and open the **[live deployment](https://dhansetu-drab.vercel.app)**.

```bash
git clone https://github.com/Tannuuuu/Dhansetu.git
cd Dhansetu
python -m http.server 8765
# open http://localhost:8765
```

Or just double-click `index.html`.

### 🎮 Try this

1. ▶️ Press **Start run** (or `R`) and watch the pipeline, live trace and sub-agents.
2. ✋ At the approval gate, open the evidence, **approve** B2 to B4 and **co-sign** B1 (it is over ₹5 lakh).
3. 🪞 Open **Needs your judgement** and decide a few ambiguous names. Each decision is saved to memory.
4. ☕ Press **Resume run** and read the morning report: rupees recovered and a **systemic branch alert**.
5. 🔁 Press **Run next cycle**: memory skips duplicate SMS and reuses your decisions.
6. 💥 Flip **F1** or **F3** under *Failure drill* and run again.
7. 📈 Switch to **50,000 · peak day**. The routing logic chews through it in about **0.3 seconds**.

⌨️ Shortcuts: `R` run · `1` `2` `3` switch views · `Esc` close the drawer · append `?speed=0.5` to the URL to slow everything down for a presentation.

---

## 🔬 Honest scope: what is real and what is simulated

| ✅ Real, runs on every click ([`engine.js`](engine.js)) | 🎭 Simulated for Round 1 |
|---|---|
| Seeded synthetic data generation | The TrueForge harness itself |
| Root-cause classification from rejection codes | LLM calls (the trace shows the calls we will make) |
| IFSC remap with retry and cached fallback | MCP servers (PFMS, NPCI mapper, IFSC directory, SMS) |
| Jaro-Winkler name matching with thresholds | |
| Batch drafting + reconciliation check | |
| Two-approver gate + idempotency keys | |
| Persistent memory (`localStorage`), audit log, report | |

### 🗺️ Round 2: 30 hours at IIT Bhubaneswar

```mermaid
gantt
    dateFormat YYYY-MM-DD HH
    axisFormat %a %H:00
    section Tanisha
    MCP servers + 3 Skills        :t1, 2027-01-15 14, 6h
    Tool Approval + memory        :t2, 2027-01-16 00, 5h
    section Manas
    Sub-agents + sandbox checks   :m1, 2027-01-15 18, 8h
    Officer dashboard + report    :m2, 2027-01-16 02, 9h
    section Both
    TrueForge setup + data        :b1, 2027-01-15 10, 4h
    Failure drills F1 to F3       :b2, 2027-01-16 10, 4h
    Demo, video, pitch            :b3, 2027-01-16 14, 2h
```

We move the `engine.js` logic into Python MCP servers (FastMCP) and the Skills, run the agents on TrueForge with its native Tool Approval, sub-agents, memory and Daytona sandbox, and drive this UI through `@truefoundry/trueforge-sdk`.

---

## 🎨 Design notes

We studied products known for clarity and borrowed what works:

- ▲ **Vercel**: a streaming log for the agent trace.
- ◆ **Linear**: dense layout, quiet borders, keyboard-first.
- 💳 **Stripe**: tabular figures so money columns line up.

One accent for action (crimson), one for structure (navy). Motion only ever explains a change of state: ease-out on enter, 120 / 240 / 420 ms tiers, staggered lists, count-up figures and a drawer for the approval step. `prefers-reduced-motion` switches it all off.

---

## 📁 Files

```
📄 index.html     app shell
🎨 styles.css     design system: tokens, motion, components
🖥️ app.js         officer console: pipeline, trace, approvals, report, memory, audit
⚙️ engine.js      agent logic: data, sub-agents, checks, memory
📘 skills/        SKILL.md for pfms-rejection-codes, name-match, citizen-notice
🖼️ docs/          screenshots for this README
```

## 🔒 Data

**100% synthetic.** Every name, beneficiary ID, phone number, Aadhaar fragment and IFSC code is generated and refers to no real person or branch. No API keys are used or committed.

---

<div align="center">

### 👥 Team Sheeshmahal · Birla Institute of Technology, Mesra

**Tanisha Choudhary** (Team Lead) · **Manas Ranjan**

🌐 [Live demo](https://dhansetu-drab.vercel.app) · ▶️ [Video](https://drive.google.com/drive/folders/1SEte0RDj9odj1Be4L1eQqdp7opGH-vRl?usp=sharing) · 📄 Pitch deck submitted on Unstop

*Built for Code Relay 5.0 · Web2 · Agentic AI & Automation × TrueFoundry*

</div>
