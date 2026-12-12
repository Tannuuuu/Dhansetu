/* DhanSetu officer console. Vanilla JS, no build step. */
(function () {
  'use strict';
  const E = window.Engine;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => n.toLocaleString('en-IN');
  const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const inrS = n => n >= 1e7 ? '₹' + (n / 1e7).toFixed(2) + ' Cr' : n >= 1e5 ? '₹' + (n / 1e5).toFixed(1) + ' L' : inr(n);
  const clock = () => new Date().toTimeString().slice(0, 8);

  const STEPS = [
    { n: 'Trigger', sub: 'Failure file lands or the 2 AM schedule fires', ag: 'orchestrator' },
    { n: 'Ingest', sub: 'Sandbox loads rows; only a summary enters context', ag: 'sandbox' },
    { n: 'Classify', sub: 'Rejection code → root cause', ag: 'classifier' },
    { n: 'Verify', sub: 'IFSC, NPCI mapper and name match', ag: 'verifier' },
    { n: 'Draft fix', sub: 'Fixes, SMS and a reconciliation check', ag: 'fixer' },
    { n: 'Approve', sub: 'Agent pauses for the officer', ag: 'officer', gate: true },
    { n: 'Act + report', sub: 'Re-queue, notify, 2-minute report', ag: 'reporter' },
  ];
  const AGENTS = [
    { k: 'Orchestrator', d: 'Plans the run and routes work', c: '#141a2e', i: 'OR' },
    { k: 'Classifier', d: 'Hands back row, cause, confidence', c: '#30436b', i: 'CL' },
    { k: 'Verifier', d: 'Hands back IFSC, seeding, name checks', c: '#b86b00', i: 'VE' },
    { k: 'Fixer', d: 'Hands back draft fixes and SMS', c: '#c0466a', i: 'FX' },
    { k: 'Reporter', d: 'Hands back the 2-minute report', c: '#1d7a4c', i: 'RP' },
  ];

  const S = {
    view: 'console', phase: 'idle', steps: STEPS.map(() => ''), opts: { n: 1212, ifscDown: false, dup: false, speed: Number(new URLSearchParams(location.search).get('speed')) || 1 },
    t0: 0, trace: [], kpi: { stuck: 0, ben: 0, ready: 0, judge: 0, unver: 0 }, causes: null,
    agents: Object.fromEntries(AGENTS.map(a => [a.k, 'idle'])), caps: new Set(), run: null, audit: [],
    memory: E.loadMemory(), report: null, tab: 'actions', runNo: null, halt: null,
  };
  window.__DS = S;
  const wait = ms => new Promise(r => setTimeout(r, ms / S.opts.speed));

  // ------------------------------------------------------------------ utils
  function toast(html) {
    const t = document.createElement('div');
    t.className = 'toast'; t.innerHTML = html;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 2600);
  }
  function countUp(el, to, f, dur = 900) {
    if (!el) return;
    const from = Number(el.dataset.v || 0);
    el.dataset.v = to;
    const start = performance.now();
    const step = now => {
      const p = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(2, -10 * p);
      el.textContent = f(from + (to - from) * (p === 1 ? 1 : e));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    const card = el.closest('.kpi');
    if (card) { card.classList.remove('bump'); void card.offsetWidth; card.classList.add('bump'); }
  }
  function audit(actor, action, detail) {
    S.audit.unshift({ ts: clock(), actor, action, detail, hash: E.hash(actor + action + detail + Date.now()) });
  }

  // ------------------------------------------------------------------ state mutators
  function log(agent, text, kind = 'info', tool = '') {
    const ms = performance.now() - S.t0;
    const ts = (ms / 1000).toFixed(1).padStart(5, '0') + 's';
    const entry = { ts, agent, text, kind, tool };
    S.trace.push(entry);
    const box = $('#term');
    if (box) {
      const empty = $('.term-empty', box); if (empty) empty.remove();
      box.insertAdjacentHTML('beforeend', lineHTML(entry));
      box.scrollTop = box.scrollHeight;
      const c = $('#term-count'); if (c) c.textContent = S.trace.length + ' events';
    }
  }
  function setStep(i, st) {
    S.steps[i] = st;
    const el = $(`.step[data-i="${i}"]`);
    if (!el) return;
    el.classList.remove('active', 'done', 'error');
    if (st) el.classList.add(st);
    $('.node', el).innerHTML = st === 'done' ? checkSVG() : st === 'error' ? '!' : String(i + 1);
  }
  function setAgent(k, st) {
    S.agents[k] = st;
    const el = $(`.agent[data-k="${k}"] .a-st`);
    if (el) { el.className = 'a-st ' + (st === 'work' ? 'work' : st === 'done' ? 'done' : ''); el.textContent = st === 'work' ? 'Working' : st === 'done' ? 'Done' : 'Idle'; }
  }
  function cap(k) {
    S.caps.add(k);
    const li = $(`#caps li[data-cap="${k}"]`);
    if (li) { li.classList.add('on'); li.classList.remove('flash'); void li.offsetWidth; li.classList.add('flash'); }
  }
  function setKpi(o) {
    Object.assign(S.kpi, o);
    const f = { stuck: inrS, ben: v => fmt(Math.round(v)), ready: v => fmt(Math.round(v)), judge: v => fmt(Math.round(v)), unver: v => fmt(Math.round(v)) };
    for (const k in o) countUp($(`#k-${k}`), o[k], f[k]);
  }
  function setStatus() {
    const el = $('#status'); if (!el) return;
    const map = { idle: ['', 'Ready'], running: ['running', 'Running'], paused: ['paused', 'Paused · awaiting approval'], acting: ['running', 'Executing approved actions'], done: ['done', 'Completed'], halted: ['halted', 'Halted · nothing moved'] };
    const [c, t] = map[S.phase];
    el.className = 'status ' + c; el.innerHTML = `<span class="dot"></span>${t}`;
    const btn = $('#run-btn');
    if (btn) btn.disabled = ['running', 'paused', 'acting'].includes(S.phase);
    const nb = $('#nav button[data-view="console"]');
    let badge = $('.badge', nb);
    if (S.phase === 'paused') { if (!badge) nb.insertAdjacentHTML('beforeend', '<span class="badge">!</span>'); }
    else if (badge) badge.remove();
  }

  // ------------------------------------------------------------------ HTML pieces
  const checkSVG = () => '<svg class="check" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function lineHTML(e) {
    return `<div class="line ${e.kind}"><span class="ts">${e.ts}</span><span class="ag ag-${e.agent}">${e.agent}</span><span class="tx">${e.tool ? `<span class="tool">${esc(e.tool)}</span>` : ''}${esc(e.text)}</span></div>`;
  }
  function causesHTML() {
    if (!S.causes) return `<div class="card-s">Root causes appear here once the Classifier runs.</div>`;
    const total = S.causes.reduce((s, c) => s + c.count, 0) || 1;
    const max = Math.max(...S.causes.map(c => c.count)) || 1;
    return `<div class="causes">${S.causes.map(c => `
      <div class="cause"><span class="c-l"><span class="sw-dot c-${c.color}"></span>${c.label}</span>
      <span class="c-v"><b>${fmt(c.count)}</b> · ${Math.round(c.count / total * 100)}% · ${inrS(c.amount)}</span>
      <span class="bar"><i class="c-${c.color}" data-w="${c.count / max}"></i></span></div>`).join('')}</div>`;
  }
  function renderCauses() {
    const el = $('#causes'); if (!el) return;
    el.innerHTML = causesHTML();
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.bar i', el).forEach(i => i.style.transform = `scaleX(${i.dataset.w})`)));
  }

  // ------------------------------------------------------------------ views
  function go(view) {
    S.view = view;
    $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    const m = $('#main');
    m.innerHTML = view === 'console' ? consoleHTML() : view === 'report' ? reportHTML() : memoryHTML();
    bindView();
    if (view === 'console') {
      renderCauses();
      for (const k in S.kpi) { const el = $(`#k-${k}`); if (el) { el.dataset.v = S.kpi[k]; el.textContent = k === 'stuck' ? inrS(S.kpi[k]) : fmt(S.kpi[k]); } }
      const t = $('#term'); if (t) t.scrollTop = t.scrollHeight;
    }
    if (view === 'report') requestAnimationFrame(() => requestAnimationFrame(() => $$('.bar i').forEach(i => i.style.transform = `scaleX(${i.dataset.w})`)));
    setStatus();
  }

  function consoleHTML() {
    const o = S.opts;
    const runLabel = S.runNo ? `Run #${S.runNo}` : `Next run #${413 + S.memory.cycle}`;
    return `<div class="view">
      <div class="head">
        <div>
          <div class="eyebrow"><span id="status" class="status"><span class="dot"></span>Ready</span><span>${runLabel} · Nightly · 02:00 IST · cycle ${S.memory.cycle + (S.runNo ? 0 : 1)}</span></div>
          <h1 class="title">Recover every <em>stuck</em> rupee.</h1>
        </div>
        <div class="controls">
          <div class="seg" id="seg-n" title="Rows in tonight's failure file">
            <button data-n="1212" class="${o.n === 1212 ? 'on' : ''}">1,212 rows</button>
            <button data-n="50000" class="${o.n === 50000 ? 'on' : ''}">50,000 · peak day</button>
          </div>
          <div class="seg" id="seg-speed" title="Demo speed">
            <button data-s="1" class="${o.speed === 1 ? 'on' : ''}">1×</button><button data-s="2" class="${o.speed === 2 ? 'on' : ''}">2×</button>
          </div>
          <button class="btn primary" id="run-btn">▶ Start run <kbd>R</kbd></button>
        </div>
      </div>
      <div class="chaos" style="margin-bottom:16px">
        <span class="chaos-label">Failure drill</span>
        <label class="toggle"><input type="checkbox" id="t-ifsc" ${o.ifscDown ? 'checked' : ''}><span class="sw"></span>F1 · IFSC API goes down</label>
        <label class="toggle"><input type="checkbox" id="t-dup" ${o.dup ? 'checked' : ''}><span class="sw"></span>F3 · Inject a duplicate row (breaks reconciliation)</label>
        <span class="card-s" style="margin-left:auto">F2 (ambiguous names) happens on every run</span>
      </div>
      <div id="banner">${bannerHTML()}</div>
      <div class="card">
        <div class="pipe">${STEPS.map((s, i) => `
          <div class="step ${s.gate ? 'gate' : ''} ${S.steps[i]}" data-i="${i}">
            ${s.gate ? '<span class="gate-tag">Human in the loop</span>' : ''}
            <div class="node">${S.steps[i] === 'done' ? checkSVG() : S.steps[i] === 'error' ? '!' : i + 1}</div><div class="rail"><i></i></div>
            <div class="s-name">${s.n}</div><div class="s-sub">${s.sub}</div><div class="s-agent">${s.ag}</div>
          </div>`).join('')}
        </div>
      </div>
      <div class="kpis">
        ${kpi('stuck', 'Money stuck', 'crimson', 'across all failed rows')}
        ${kpi('ben', 'Beneficiaries', 'navy', 'in tonight\'s failure file')}
        ${kpi('ready', 'Auto-fixable', 'green', 'verified, waiting for approval')}
        ${kpi('judge', 'Need your judgement', 'amber', 'ambiguous identity (F2)')}
        ${kpi('unver', 'Unverified or escalated', 'slate', 'never auto-fixed')}
      </div>
      <div class="grid2">
        <div class="term">
          <div class="term-h"><span class="lights"><i></i><i></i><i></i></span><span class="t">Agent trace</span><span class="s" id="term-count">${S.trace.length} events</span></div>
          <div class="term-b" id="term">${S.trace.length ? S.trace.map(lineHTML).join('') : `<div class="term-empty"><b>Nothing has run yet.</b><br>Press <b>Start run</b> or <b>R</b>. Every tool call, sub-agent hand-off and memory hit streams here.</div>`}</div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-h"><span class="card-t">Root causes</span><span class="card-s">Classifier · pfms-rejection-codes</span></div><div class="card-b" id="causes"></div></div>
          <div class="card"><div class="card-h"><span class="card-t">Sub-agents</span><span class="card-s">TrueForge spawn_subagent</span></div>
            <div class="card-b agents">${AGENTS.map(a => `<div class="agent" data-k="${a.k}"><span class="a-ico" style="background:${a.c}">${a.i}</span><div><div class="a-n">${a.k}</div><div class="a-d">${a.d}</div></div><span class="a-st ${S.agents[a.k] === 'work' ? 'work' : S.agents[a.k] === 'done' ? 'done' : ''}">${S.agents[a.k] === 'work' ? 'Working' : S.agents[a.k] === 'done' ? 'Done' : 'Idle'}</span></div>`).join('')}</div></div>
        </div>
      </div>
    </div>`;
  }
  function kpi(k, l, c, s) {
    return `<div class="card kpi"><div class="k-l"><span class="k-dot c-${c}"></span>${l}</div><div class="k-v" id="k-${k}">0</div><div class="k-s">${s}</div></div>`;
  }
  function bannerHTML() {
    if (S.phase === 'paused' && S.run) {
      const n = S.run.batches.length;
      return `<div class="banner paused"><div class="b-ico">‖</div><div><div class="b-t">The agent paused before ${n} irreversible action${n > 1 ? 's' : ''}.</div>
        <div class="b-s">Nothing has been re-sent or messaged. Review the evidence, approve or reject each batch, then resume.</div></div>
        <div class="b-a"><button class="btn primary" data-act="open-drawer">Review approvals</button></div></div>`;
    }
    if (S.phase === 'halted' && S.halt) {
      const r = S.halt;
      return `<div class="banner halt"><div class="b-ico">!</div><div><div class="b-t">Run halted before approval: the numbers do not add up.</div>
        <div class="b-s">${r.dup} beneficiary appears twice in the failure file. The sandbox reconciliation check failed, so nothing was queued and no money moved. The full trace is saved for an engineer to replay.</div>
        <div class="eq">failed rows ${fmt(r.failed)} ≠ unique beneficiaries ${fmt(r.unique)} · routed ${fmt(r.accounted)}</div></div>
        <div class="b-a"><button class="btn" data-act="download-trace">Download trace</button></div></div>`;
    }
    if (S.phase === 'done') {
      return `<div class="banner" style="background:var(--green-50);border:1px solid rgba(29,122,76,.25)"><div class="b-ico" style="background:var(--green)">✓</div><div><div class="b-t">Run complete. The morning report is ready.</div><div class="b-s">It takes under 2 minutes to read and act on.</div></div><div class="b-a"><button class="btn green" data-act="report">Open report</button></div></div>`;
    }
    return '';
  }
  function refreshBanner() { const b = $('#banner'); if (b) { b.innerHTML = bannerHTML(); bindView(); } }

  // ------------------------------------------------------------------ run
  function resetRun() {
    S.steps = STEPS.map(() => ''); S.trace = []; S.kpi = { stuck: 0, ben: 0, ready: 0, judge: 0, unver: 0 }; S.causes = null;
    S.agents = Object.fromEntries(AGENTS.map(a => [a.k, 'idle'])); S.caps = new Set(); S.run = null; S.halt = null; S.report = null;
    $$('#caps li').forEach(li => li.classList.remove('on', 'flash'));
  }

  async function startRun() {
    if (['running', 'paused', 'acting'].includes(S.phase)) return;
    resetRun();
    S.phase = 'running'; S.runNo = 413 + S.memory.cycle; S.t0 = performance.now();
    if (S.view !== 'console') go('console'); else go('console');
    const o = S.opts, mem = S.memory, cyc = mem.cycle + 1;
    audit('Scheduler', 'run.start', `Run #${S.runNo}, ${fmt(o.n)} rows${o.ifscDown ? ', F1 drill' : ''}${o.dup ? ', F3 drill' : ''}`);

    // 1 trigger
    setStep(0, 'active'); setAgent('Orchestrator', 'work');
    log('Orchestrator', `Run #${S.runNo} started · trigger: nightly schedule 02:00 IST · cycle ${cyc}`);
    await wait(650);
    cap('mcp');
    log('Orchestrator', `district="Khordha", scheme="PMS-SC", cycle=${cyc}`, 'info', 'pfms-mock.fetch_failure_file');
    const rows = E.generate({ n: o.n, cycle: cyc, injectDuplicate: o.dup });
    await wait(750);
    const kb = Math.round(rows.length * 152 / 1024);
    log('Orchestrator', `Received ${fmt(rows.length)} failed transactions (${kb > 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB'})`, 'ok');
    setStep(0, 'done');

    // 2 ingest
    setStep(1, 'active'); cap('context');
    log('Sandbox', `Large Tool Results: payload written to /runs/${S.runNo}/failures.csv. The model context gets a 6-line summary, not ${fmt(rows.length)} rows.`, 'code');
    await wait(750); cap('sandbox');
    log('Sandbox', 'df = pd.read_csv("failures.csv"); df.amount.sum(), df.shape', 'code', 'sandbox.exec');
    const total = E.sum(rows);
    await wait(450);
    setKpi({ stuck: total, ben: rows.length });
    log('Sandbox', `→ ${inr(total)} stuck across ${fmt(rows.length)} rows`, 'ok');
    await wait(500); cap('memory');
    const watched = Object.entries(mem.branches).filter(([, b]) => b.streak >= 2).map(([k]) => k);
    log('Memory', `Recalled ${watched.length} watch-listed branch(es) [${watched.join(', ') || 'none'}], ${Object.keys(mem.decisions).length} past officer decisions, ${fmt(mem.notified.length)} citizens already notified.`, 'mem');
    setStep(1, 'done');

    // 3 classify
    setStep(2, 'active'); cap('subagents'); setAgent('Classifier', 'work');
    log('Orchestrator', 'Spawned Classifier with Skill pfms-rejection-codes', 'info', 'spawn_subagent');
    await wait(600);
    log('Classifier', 'Loaded SKILL.md: 6 rejection families with documented remedies', 'info', 'skill:pfms-rejection-codes');
    log('Classifier', 'df.groupby("code").agg(n=("id","size"), amt=("amount","sum"))', 'code', 'sandbox.exec');
    const causes = E.classify(rows); S.causes = causes;
    await wait(700); renderCauses();
    const top = [...causes].sort((a, b) => b.count - a.count).slice(0, 3);
    log('Classifier', 'Top causes: ' + top.map(c => `${c.label} ${Math.round(c.count / rows.length * 100)}%`).join(' · '), 'ok');
    const hot = rows.filter(r => r.ifsc === E.HOT_BRANCH.ifsc).length;
    if (watched.includes(E.HOT_BRANCH.ifsc)) log('Memory', `Watch-listed branch ${E.HOT_BRANCH.ifsc} checked first: ${fmt(hot)} failures tonight (${(hot / rows.length * 100).toFixed(1)}% of all rows).`, 'mem');
    await wait(400);
    log('Classifier', `Handed back {row_id, cause, confidence} for ${fmt(rows.length)} rows`, 'ok');
    setAgent('Classifier', 'done'); setStep(2, 'done');

    // 4 verify
    setStep(3, 'active'); setAgent('Verifier', 'work');
    log('Orchestrator', 'Spawned Verifier with ifsc-lookup, npci-mapper and Skill name-match', 'info', 'spawn_subagent');
    await wait(550);
    const nIfsc = rows.filter(r => r.code === 'INVALID_IFSC').length;
    if (o.ifscDown) {
      for (let a = 1; a <= 3; a++) { log('Verifier', `attempt ${a}/3 → timeout after ${2 ** a}s`, 'warn', 'ifsc-lookup.resolve'); await wait(600); }
      log('Verifier', 'IFSC API unreachable. Switching to the cached IFSC master (synced 92 days ago). Rows it cannot confirm are marked "unverified" and are never auto-fixed.', 'warn');
      audit('Verifier', 'fallback.cached_ifsc', 'ifsc-lookup timed out 3 times');
    } else {
      log('Verifier', `Resolving ${fmt(nIfsc)} IFSC codes against the live directory`, 'info', 'ifsc-lookup.resolve');
      await wait(600);
    }
    const nA = rows.filter(r => r.code === 'AADHAAR_NOT_SEEDED' || r.code === 'NPCI_INACTIVE').length;
    log('Verifier', `Checking Aadhaar-bank seeding for ${fmt(nA)} citizens`, 'info', 'npci-mapper.lookup');
    await wait(550);
    log('Verifier', 'Jaro-Winkler name match on a local model: personal data never leaves this machine', 'info', 'skill:name-match');
    const v = E.verify(rows, { ifscDown: o.ifscDown, memory: mem });
    await wait(650);
    if (v.reusedDecisions) log('Memory', `Applied ${v.reusedDecisions} past officer decision(s) on name matches instead of asking again.`, 'mem');
    const ready = v.requeue.length + v.ifscFix.length + v.nameFix.length;
    setKpi({ ready, judge: v.judgement.length, unver: v.unverified.length + v.escalate.length });
    log('Verifier', `Handed back: ${fmt(ready)} auto-fixable · ${fmt(v.judgement.length)} need judgement · ${fmt(v.unverified.length)} unverified · ${fmt(v.escalate.length)} escalated · ${fmt(v.notify.length)} need a citizen action`, 'ok');
    setAgent('Verifier', 'done'); setStep(3, 'done');

    // 5 draft + reconcile
    setStep(4, 'active'); setAgent('Fixer', 'work');
    log('Orchestrator', 'Spawned Fixer with Skill citizen-notice', 'info', 'spawn_subagent');
    await wait(500);
    const batches = E.draft(v);
    for (const b of batches) { log('Fixer', `${b.id} · ${b.title} · ${fmt(b.count)} rows${b.amount ? ' · ' + inr(b.amount) : ''}`, 'info', b.tools.join(' + ')); await wait(230); }
    if (v.skippedSms) log('Memory', `Skipped ${fmt(v.skippedSms)} duplicate SMS: these citizens were already told last cycle.`, 'mem');
    log('Fixer', 'Drafted citizen SMS in Odia, Hindi and English', 'info', 'skill:citizen-notice');
    await wait(500);
    log('Sandbox', 'assert failed == fixed + escalated  # in rows and in ₹', 'code', 'sandbox.exec');
    await wait(750);
    const rec = E.reconcile(rows, v);
    if (!rec.ok) return halt(rec);
    log('Sandbox', `✓ Reconciled: ${fmt(rec.unique)} rows = ${fmt(rec.accounted)} routed · ${inr(rec.uniqAmt)} = ${inr(rec.accAmt)}`, 'ok');
    setAgent('Fixer', 'done'); setStep(4, 'done');

    // 6 gate
    setStep(5, 'active'); cap('approval');
    S.run = { rows, v, batches, rec, judgement: v.judgement.slice(), decisions: {} };
    const tools = [...new Set(batches.flatMap(b => b.tools))];
    log('Orchestrator', `PAUSED before irreversible tools: ${tools.join(', ')}. Waiting for the officer.`, 'gate');
    audit('Orchestrator', 'tool_approval.requested', `${batches.length} batches, ${inr(batches.reduce((s, b) => s + b.amount, 0))}`);
    S.phase = 'paused'; setStatus(); refreshBanner();
    toast('Agent paused · <b>approval needed</b>');
    await wait(500);
    openDrawer();
  }

  function halt(rec) {
    S.phase = 'halted'; S.halt = rec;
    setStep(4, 'error'); setAgent('Fixer', 'idle');
    log('Sandbox', `✗ Reconciliation failed: ${fmt(rec.failed)} failed rows, ${fmt(rec.unique)} unique beneficiaries. ${rec.dup} duplicate found.`, 'error');
    log('Orchestrator', 'HALT before approval. Nothing queued, nothing sent. Alerting the officer with the full trace.', 'error');
    audit('Orchestrator', 'run.halted', `reconciliation mismatch: ${rec.dup} duplicate`);
    setStatus(); refreshBanner();
    toast('Run halted · <b style="color:#ff9fb0">nothing moved</b>');
  }

  // ------------------------------------------------------------------ drawer
  function openDrawer() {
    if (!S.run) return;
    renderDrawer();
    $('#drawer').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false');
    $('#backdrop').classList.add('open');
  }
  function closeDrawer() {
    $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true');
    $('#backdrop').classList.remove('open');
  }
  const SMS = [
    { lang: 'Odia', t: 'ଆପଣଙ୍କ ଛାତ୍ରବୃତ୍ତି ₹1,500 ଜମା ହୋଇପାରିଲା ନାହିଁ, କାରଣ ଆପଣଙ୍କ ଆଧାର ବ୍ୟାଙ୍କ ଖାତା ସହ ଯୋଡ଼ା ହୋଇନାହିଁ। ଦୟାକରି ଆଧାର ନେଇ ନିଜ ବ୍ୟାଙ୍କ ଶାଖାକୁ ଯାଆନ୍ତୁ।' },
    { lang: 'Hindi', t: 'आपकी छात्रवृत्ति ₹1,500 जमा नहीं हो सकी क्योंकि आपका आधार बैंक खाते से जुड़ा नहीं है। कृपया आधार लेकर अपनी बैंक शाखा जाएँ। कोई शुल्क नहीं।' },
    { lang: 'English', t: 'Your scholarship of ₹1,500 could not be credited because your Aadhaar is not linked to your bank account. Please visit your branch with your Aadhaar. No fee is charged.' },
  ];
  function evidenceHTML(b) {
    const rows = b.rows.slice(0, 5);
    let head, body;
    if (b.id === 'B1') { head = ['Beneficiary', 'Amount', 'Failed account', 'NPCI-mapped account'];
      body = rows.map(r => [`${esc(r.name)}<div class="mono" style="color:var(--muted)">${r.id}</div>`, inr(r.amount), `<span class="strike mono">${r.ifsc}</span>`, `<span class="arrow">→</span><span class="mono">Aadhaar ${r.aadhaar.slice(-4)} · APB</span>`]); }
    else if (b.id === 'B2') { head = ['Beneficiary', 'Amount', 'Old IFSC (merged bank)', 'Verified new IFSC'];
      body = rows.map(r => [`${esc(r.name)}<div class="mono" style="color:var(--muted)">${r.id}</div>`, inr(r.amount), `<span class="strike mono">${r.oldIfsc}</span>`, `<span class="arrow">→</span><span class="mono">${r.newIfsc}</span>`]); }
    else if (b.id === 'B3') { head = ['Scheme record', 'Bank record', 'Score', 'Amount'];
      body = rows.map(r => [esc(r.name), esc(r.bankName), `<b style="color:var(--green)">${(r.score || 1).toFixed(2)}</b>`, inr(r.amount)]); }
    else { head = ['Beneficiary', 'Language', 'Why the money stopped', 'Phone'];
      body = rows.map(r => [esc(r.name), r.lang, esc(r.fix), `<span class="mono">${r.phone}</span>`]); }
    const langs = b.id === 'B4' ? (() => { const c = {}; b.rows.forEach(r => c[r.lang] = (c[r.lang] || 0) + 1); return Object.entries(c).map(([k, n]) => `${k} ${fmt(n)}`).join(' · '); })() : '';
    return `<details class="ev"><summary><span class="chev">›</span>Evidence · first ${rows.length} of ${fmt(b.count)} rows${langs ? ' · ' + langs : ''}</summary>
      <table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${b.id === 'B4' ? SMS.map(s => `<div class="sms"><div class="lang">${s.lang} · draft</div>${s.t}</div>`).join('') : ''}</details>`;
  }
  function batchHTML(b, i) {
    const irr = t => t === 're_queue_payment' || t === 'update_bank_details' || t === 'send_sms_batch';
    let act;
    if (b.state === 'pending') act = `<span class="note">${b.cosign ? 'Over ₹5,00,000: a second approver must co-sign.' : 'One approval releases this batch.'}</span>
      <button class="btn sm ghost" data-rej="${b.id}">Reject</button><button class="btn sm green" data-app="${b.id}">Approve</button>`;
    else if (b.state === 'cosign') act = `<span class="note amber">Approved by you · waiting for a second approver</span>
      <button class="btn sm ghost" data-rej="${b.id}">Withdraw</button><button class="btn sm navy" data-cos="${b.id}">Co-sign as Additional DWO</button>`;
    else if (b.state === 'approved') act = `<span class="note green">✓ Approved${b.cosign ? ' and co-signed' : ''} · will run with idempotency key ${E.hash(b.id + S.runNo)}</span><button class="btn sm ghost" data-undo="${b.id}">Undo</button>`;
    else act = `<span class="note">✗ Rejected · nothing in this batch will be sent</span><button class="btn sm ghost" data-undo="${b.id}">Undo</button>`;
    return `<div class="batch ${b.state}" style="animation-delay:${i * 60}ms">
      <div class="b-top"><div><div class="b-tools">${b.tools.map(t => `<span class="tool-chip ${irr(t) ? 'irr' : ''}">${t}</span>`).join('')}</div>
        <div class="b-title">${b.id} · ${b.title}</div><div class="b-why">${b.why}</div></div>
        <div class="b-amt">${b.amount ? `<div class="v">${inr(b.amount)}</div>` : `<div class="v">${fmt(b.count)}</div>`}<div class="s">${b.amount ? fmt(b.count) + ' beneficiaries' : 'SMS to citizens'}</div></div></div>
      <div class="b-meta"><span class="pill red">Irreversible</span>${b.cosign ? '<span class="pill amber">Needs 2 approvers</span>' : ''}<span class="pill">Reconciled ✓</span>${b.kind === 'money' ? '<span class="pill green">Idempotent: no double pay</span>' : ''}</div>
      ${evidenceHTML(b)}
      <div class="b-act">${act}</div></div>`;
  }
  function judgeHTML(r, i) {
    const pct = Math.max(0, Math.min(1, r.score)) * 100;
    return `<div class="judge" data-j="${r.id}" style="animation-delay:${i * 60}ms">
      <div class="j-cols">
        <div class="j-rec"><div class="l">Scheme record</div><div class="n">${esc(r.name)}</div><div class="m">${r.id} · Aadhaar ${r.aadhaar.slice(-4)}</div></div>
        <div class="meter"><div class="v">${r.score.toFixed(2)}</div><div class="track"><i style="left:${pct}%"></i></div><div class="l">name-match score</div></div>
        <div class="j-rec"><div class="l">Bank record</div><div class="n">${esc(r.bankName)}</div><div class="m">${r.bank} · ${r.branch}</div></div>
      </div>
      <div class="j-ev"><span>Same Aadhaar last 4 digits</span><span>Same district</span><span>Same scheme ID</span><span class="x">Score between 0.70 and 0.92</span></div>
      <div class="j-act"><button class="btn sm" data-jd="${r.id}" data-v="diff">Different person → escalate</button><button class="btn sm green" data-jd="${r.id}" data-v="same">Same person → fix and re-send</button></div></div>`;
  }
  function renderDrawer() {
    const R = S.run; if (!R) return;
    const pendingJ = R.judgement.filter(r => !R.decisions[r.id]);
    const decided = R.batches.filter(b => b.state === 'approved' || b.state === 'rejected').length;
    const appAmt = R.batches.filter(b => b.state === 'approved').reduce((s, b) => s + b.amount, 0);
    const allDone = decided === R.batches.length;
    const showJ = pendingJ.slice(0, 6);
    $('#drawer').innerHTML = `
      <div class="dr-h"><div class="eyebrow">TrueForge Tool Approval · Run #${S.runNo}</div>
        <h2>Approve before anything moves</h2>
        <p>Every batch below passed verification and the sandbox reconciliation check. Approving releases it; rejecting drops it. Batches over ₹5,00,000 need a second approver.</p></div>
      <div class="tabs"><button data-tab="actions" class="${S.tab === 'actions' ? 'on' : ''}">Irreversible actions <span class="cnt">${R.batches.length}</span></button>
        <button data-tab="judge" class="${S.tab === 'judge' ? 'on' : ''}">Needs your judgement <span class="cnt">${pendingJ.length}</span></button></div>
      <div class="dr-b">${S.tab === 'actions' ? R.batches.map(batchHTML).join('') :
        (showJ.length ? showJ.map(judgeHTML).join('') + (pendingJ.length > 6 ? `<div class="card-s" style="text-align:center">${pendingJ.length - 6} more stay in your queue and appear in the morning report.</div>` : '')
          : `<div class="empty"><h3>Queue clear</h3>Every ambiguous case has a decision. Each one is saved to memory for next cycle.</div>`)}</div>
      <div class="dr-f"><span class="sum"><b>${decided}/${R.batches.length}</b> batches decided · <b>${inr(appAmt)}</b> approved · ${Object.keys(R.decisions).length} judgement call(s)</span>
        <span style="margin-left:auto"></span><button class="btn ghost" data-act="close-drawer">Close</button>
        <button class="btn primary" data-act="resume" ${allDone ? '' : 'disabled'}>Resume run →</button></div>`;
    bindDrawer();
  }
  function bindDrawer() {
    const d = $('#drawer'), R = S.run;
    const B = id => R.batches.find(b => b.id === id);
    $$('[data-tab]', d).forEach(b => b.onclick = () => { S.tab = b.dataset.tab; renderDrawer(); });
    $$('[data-app]', d).forEach(b => b.onclick = () => {
      const x = B(b.dataset.app);
      if (x.cosign) { x.state = 'cosign'; audit('Officer (DWO)', 'approve.first', `${x.id} ${inr(x.amount)}`); log('Officer', `Approved ${x.id} (1 of 2 approvers)`, 'gate'); }
      else { x.state = 'approved'; audit('Officer (DWO)', 'approve', `${x.id} ${x.amount ? inr(x.amount) : fmt(x.count) + ' SMS'}`); log('Officer', `Approved ${x.id} · ${x.title}`, 'gate'); toast(`${x.id} <b>approved</b>`); }
      renderDrawer();
    });
    $$('[data-cos]', d).forEach(b => b.onclick = () => {
      const x = B(b.dataset.cos); x.state = 'approved';
      audit('Officer (ADWO)', 'approve.cosign', `${x.id} ${inr(x.amount)}`); log('Officer', `Co-signed ${x.id} · ${inr(x.amount)} released`, 'gate'); toast(`${x.id} <b>co-signed</b>`); renderDrawer();
    });
    $$('[data-rej]', d).forEach(b => b.onclick = () => { const x = B(b.dataset.rej); x.state = 'rejected'; audit('Officer (DWO)', 'reject', x.id); log('Officer', `Rejected ${x.id}. Nothing in it will be sent.`, 'gate'); renderDrawer(); });
    $$('[data-undo]', d).forEach(b => b.onclick = () => { const x = B(b.dataset.undo); x.state = 'pending'; audit('Officer (DWO)', 'undo', x.id); renderDrawer(); });
    $$('[data-jd]', d).forEach(b => b.onclick = () => {
      const id = b.dataset.jd, val = b.dataset.v;
      const card = b.closest('.judge'); card.classList.add('gone');
      const r = R.judgement.find(x => x.id === id);
      R.decisions[id] = val;
      S.memory.decisions[E.normName(r.name) + '|' + E.normName(r.bankName)] = val;
      audit('Officer (DWO)', 'judgement.' + val, `${r.name} vs ${r.bankName} (${r.score.toFixed(2)})`);
      log('Officer', `${r.name} vs ${r.bankName}: ${val === 'same' ? 'same person → fix' : 'different person → escalate'} (saved to memory)`, 'gate');
      setKpi({ judge: R.judgement.filter(x => !R.decisions[x.id]).length });
      setTimeout(renderDrawer, 240);
    });
    $$('[data-act]', d).forEach(b => b.onclick = () => action(b.dataset.act));
  }

  // ------------------------------------------------------------------ act + report
  async function resume() {
    const R = S.run; closeDrawer();
    setStep(5, 'done'); S.phase = 'acting'; setStatus(); refreshBanner();
    log('Orchestrator', 'Approvals received. Resuming.', 'ok');
    audit('Orchestrator', 'run.resume', `${R.batches.filter(b => b.state === 'approved').length} approved, ${R.batches.filter(b => b.state === 'rejected').length} rejected`);
    setStep(6, 'active'); setAgent('Orchestrator', 'work');
    await wait(500);
    const timeline = [];
    let recovered = 0, reached = 0, notified = 0;
    for (const b of R.batches) {
      const key = E.hash(b.id + S.runNo);
      if (b.state === 'approved') {
        for (const t of b.tools) { log('Orchestrator', `batch="${b.id}", rows=${b.count}, idempotency_key="${key}"`, 'info', `pfms-mock.${t}`); await wait(380); }
        if (b.kind === 'money') { recovered += b.amount; reached += b.count; } else notified += b.count;
        log('Orchestrator', b.kind === 'money' ? `✓ ${fmt(b.count)} payments re-queued · ${inr(b.amount)}` : `✓ ${fmt(b.count)} SMS sent`, 'ok');
        timeline.push({ c: '', t: `${b.id} · ${b.title}`, k: b.tools.join(' + '), v: b.amount ? inr(b.amount) : fmt(b.count) + ' SMS' });
      } else {
        log('Orchestrator', `${b.id} rejected by the officer · skipped`, 'warn');
        timeline.push({ c: 'red', t: `${b.id} · rejected by officer`, k: 'nothing sent', v: '—' });
      }
    }
    const same = R.judgement.filter(r => R.decisions[r.id] === 'same');
    if (same.length) {
      const amt = E.sum(same); recovered += amt; reached += same.length;
      log('Orchestrator', `rows=${same.length} confirmed by officer, idempotency_key="${E.hash('J' + S.runNo)}"`, 'info', 'pfms-mock.update_bank_details + re_queue_payment');
      await wait(380);
      timeline.push({ c: '', t: `Officer-confirmed name matches`, k: 'update_bank_details + re_queue_payment', v: inr(amt) });
    }
    // memory
    cap('memory');
    const mem = S.memory, rows = R.rows;
    mem.cycle += 1;
    const hotCount = rows.filter(r => r.ifsc === E.HOT_BRANCH.ifsc).length;
    const hb = mem.branches[E.HOT_BRANCH.ifsc] || { name: E.HOT_BRANCH.branch, bank: E.HOT_BRANCH.bank, streak: 0, total: 0 };
    if (hotCount / rows.length >= 0.05) { hb.streak += 1; hb.total += hotCount; } else hb.streak = 0;
    mem.branches[E.HOT_BRANCH.ifsc] = hb;
    const smsB = R.batches.find(b => b.id === 'B4' && b.state === 'approved');
    if (smsB) mem.notified = Array.from(new Set(mem.notified.concat(smsB.rows.map(r => r.id)))).slice(-60000);
    mem.runs.unshift({ run: S.runNo, at: new Date().toISOString(), rows: rows.length, recovered });
    E.saveMemory(mem);
    log('Memory', `Saved: branch ${E.HOT_BRANCH.ifsc} streak = ${hb.streak} cycles, ${Object.keys(mem.decisions).length} officer decisions, ${fmt(mem.notified.length)} notified citizens.`, 'mem');
    setAgent('Orchestrator', 'done'); setAgent('Reporter', 'work');
    await wait(600);
    log('Reporter', 'Building the 2-minute morning report', 'info', 'report.compose');
    const v = R.v;
    S.report = {
      runNo: S.runNo, at: new Date(), total: E.sum(rows), ben: rows.length, recovered, reached, notified, skippedSms: v.skippedSms,
      judgementLeft: R.judgement.filter(r => !R.decisions[r.id]).length, unverified: v.unverified.length, escalate: v.escalate.length,
      unverifiedAmt: E.sum(v.unverified), escalateAmt: E.sum(v.escalate), causes: S.causes, hb, hotCount, timeline, ifscDown: S.opts.ifscDown,
      reused: v.reusedDecisions, notifyNeeded: v.notify.length,
    };
    await wait(600);
    log('Reporter', `Report ready: ${inrS(recovered)} back in the pipeline for ${fmt(reached)} citizens`, 'ok');
    audit('Reporter', 'report.ready', `Run #${S.runNo}: ${inr(recovered)} re-queued`);
    setAgent('Reporter', 'done'); setStep(6, 'done');
    S.phase = 'done'; setStatus(); refreshBanner();
    toast(`Run complete · <b>${inrS(recovered)} recovered</b>`);
    setTimeout(() => go('report'), 1100 / S.opts.speed);
  }

  function reportHTML() {
    const r = S.report;
    if (!r) return `<div class="view"><div class="card empty"><h3>No report yet</h3>Run the agent from the console. The report appears here when the run ends.<div style="margin-top:16px"><button class="btn primary" data-act="console">Go to run console</button></div></div></div>`;
    const pct = Math.round(r.recovered / r.total * 100);
    const max = Math.max(...r.causes.map(c => c.count));
    const todo = [];
    if (r.judgementLeft) todo.push(`<b>${r.judgementLeft} name matches</b> still need your judgement`);
    if (r.unverified) todo.push(`<b>${fmt(r.unverified)} rows (${inrS(r.unverifiedAmt)})</b> are unverified because the IFSC API was down. Re-check at 06:00.`);
    if (r.hb.streak >= 3) todo.push(`Send the drafted letter on <b>${E.HOT_BRANCH.ifsc}</b> to the Lead District Manager`);
    if (r.escalate) todo.push(`<b>${fmt(r.escalate)} escalated rows</b> need a field visit or a fresh account`);
    return `<div class="view">
      <div class="head"><div><div class="eyebrow">Morning report · Khordha · Post-matric scholarship · Run #${r.runNo}</div><h1 class="title">Good morning. Here is <em>last night</em>.</h1></div>
        <div class="controls"><span class="readtime">◷ Under 2 minutes to read</span><button class="btn" data-act="download-report">Download JSON</button><button class="btn primary" data-act="next-cycle">Run next cycle</button></div></div>
      <div class="card rep-hero">
        <div><span class="pill green">Completed ${r.at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
          <h2><em>${inrS(r.recovered)}</em> is back on its way to ${fmt(r.reached)} citizens.</h2>
          <p>That is ${pct}% of the ${inrS(r.total)} that failed last night, re-sent only after your approval. ${fmt(r.notified)} citizens were told by SMS what to do next.</p></div>
        <div class="rep-kpis">
          <div class="rk green"><div class="v">${inrS(r.recovered)}</div><div class="l">Re-queued after approval</div></div>
          <div class="rk"><div class="v">${fmt(r.notified)}</div><div class="l">Citizens notified${r.skippedSms ? ` · ${fmt(r.skippedSms)} duplicates skipped` : ''}</div></div>
          <div class="rk red"><div class="v">${fmt(r.judgementLeft + r.unverified + r.escalate)}</div><div class="l">Still need a human</div></div>
          <div class="rk"><div class="v">${fmt(r.ben)}</div><div class="l">Failed rows processed</div></div>
        </div>
      </div>
      <div class="rep-grid">
        <div class="stack">
          <div class="card"><div class="card-h"><span class="card-t">What you need to do next</span><span class="card-s">${todo.length} item${todo.length === 1 ? '' : 's'}</span></div>
            <div class="card-b todo stagger">${todo.length ? todo.map((t, i) => `<div class="todo-i" style="--i:${i}"><span class="n">${i + 1}</span><span class="t">${t}</span></div>`).join('') : '<div class="card-s">Nothing. Every failed row has an outcome.</div>'}</div></div>
          <div class="card"><div class="card-h"><span class="card-t">Alerts</span><span class="card-s">from memory and the failure drill</span></div>
            <div class="card-b stack" style="gap:8px">
              ${r.hb.streak >= 3 ? `<div class="alert red"><span class="i">!</span><div><div class="t">Systemic issue: ${E.HOT_BRANCH.ifsc} · ${E.HOT_BRANCH.branch}</div><div class="s">This branch failed in ${r.hb.streak} cycles in a row (${fmt(r.hotCount)} rows tonight). A letter to the Lead District Manager is drafted.</div></div></div>` :
                `<div class="alert amber"><span class="i">◎</span><div><div class="t">Watching ${E.HOT_BRANCH.ifsc}</div><div class="s">Streak: ${r.hb.streak} cycle(s). An alert is raised at 3.</div></div></div>`}
              ${r.ifscDown ? `<div class="alert amber"><span class="i">!</span><div><div class="t">${fmt(r.unverified)} rows unverified: IFSC API was down (F1)</div><div class="s">The agent retried 3 times, used the cached master and never auto-fixed what it could not confirm.</div><div style="margin-top:8px"><button class="btn sm" data-act="recheck">Schedule re-check</button></div></div></div>` : ''}
              ${r.reused ? `<div class="alert green"><span class="i">✓</span><div><div class="t">${r.reused} past decision(s) reused</div><div class="s">Name matches you decided last cycle were applied without asking again.</div></div></div>` : ''}
            </div></div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-h"><span class="card-t">Why payments failed</span><span class="card-s">${fmt(r.ben)} rows</span></div>
            <div class="card-b causes">${r.causes.map(c => `<div class="cause"><span class="c-l"><span class="sw-dot c-${c.color}"></span>${c.label}</span><span class="c-v"><b>${fmt(c.count)}</b> · ${inrS(c.amount)}</span><span class="bar"><i class="c-${c.color}" data-w="${c.count / max}"></i></span></div>`).join('')}</div></div>
          <div class="card"><div class="card-h"><span class="card-t">What the agent did</span><span class="card-s">every action is idempotent and logged</span></div>
            <div class="card-b timeline">${r.timeline.map(t => `<div class="tl"><span class="d ${t.c}"></span><div><div>${t.t}</div><div class="k">${t.k}</div></div><b class="num">${t.v}</b></div>`).join('')}</div></div>
        </div>
      </div></div>`;
  }

  function memoryHTML() {
    const m = S.memory;
    const br = Object.entries(m.branches);
    const dec = Object.entries(m.decisions);
    return `<div class="view">
      <div class="head"><div><div class="eyebrow">TrueForge Memory · persists between runs</div><h1 class="title">What the agent <em>remembers</em>.</h1></div>
        <div class="controls"><button class="btn" data-act="reset-memory">Reset memory</button></div></div>
      <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
        <div class="card kpi"><div class="k-l">Cycles completed</div><div class="k-v">${m.cycle}</div><div class="k-s">since memory was reset</div></div>
        <div class="card kpi"><div class="k-l">Watch-listed branches</div><div class="k-v">${br.filter(([, b]) => b.streak >= 2).length}</div><div class="k-s">checked first every run</div></div>
        <div class="card kpi"><div class="k-l">Officer decisions</div><div class="k-v">${dec.length}</div><div class="k-s">reused instead of asking again</div></div>
        <div class="card kpi"><div class="k-l">Citizens notified</div><div class="k-v">${fmt(m.notified.length)}</div><div class="k-s">never messaged twice</div></div>
      </div>
      <div class="rep-grid" style="margin-top:0">
        <div class="stack">
          <div class="card"><div class="card-h"><span class="card-t">Branch watch-list</span><span class="card-s">alert at 3 cycles in a row</span></div>
            <div class="card-b"><table class="tbl"><thead><tr><th>Branch</th><th>Streak</th><th>Failures seen</th></tr></thead><tbody>
              ${br.map(([k, b]) => `<tr><td><div class="mono">${k}</div><div class="card-s">${b.bank} · ${b.name}</div></td><td><span class="streak">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= b.streak ? 'on' : ''}"></i>`).join('')}</span> ${b.streak}</td><td>${fmt(b.total)}</td></tr>`).join('')}
            </tbody></table></div></div>
          <div class="card"><div class="card-h"><span class="card-t">Officer decisions</span><span class="card-s">name-match judgements</span></div>
            <div class="card-b">${dec.length ? `<table class="tbl"><tbody>${dec.slice(-12).reverse().map(([k, v]) => `<tr><td>${esc(k.replace('|', '  ↔  '))}</td><td><span class="pill ${v === 'same' ? 'green' : 'red'}">${v === 'same' ? 'Same person' : 'Different person'}</span></td></tr>`).join('')}</tbody></table>` : '<div class="card-s">No decisions yet. They appear after you judge a name match.</div>'}</div></div>
        </div>
        <div class="card"><div class="card-h"><span class="card-t">Audit log</span><span class="card-s">${S.audit.length} entries this session</span></div>
          <div class="card-b">${S.audit.length ? `<table class="tbl"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead><tbody>
            ${S.audit.slice(0, 40).map((a, i) => `<tr style="animation-delay:${Math.min(i, 12) * 30}ms"><td class="mono">${a.ts}</td><td>${esc(a.actor)}</td><td class="mono">${esc(a.action)}</td><td>${esc(a.detail)}<div class="mono" style="color:var(--muted)">#${a.hash}</div></td></tr>`).join('')}
          </tbody></table>` : '<div class="card-s">Nothing logged yet. Start a run from the console.</div>'}</div></div>
      </div></div>`;
  }

  // ------------------------------------------------------------------ actions + binding
  function download(name, obj) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function action(a) {
    switch (a) {
      case 'open-drawer': openDrawer(); break;
      case 'close-drawer': closeDrawer(); break;
      case 'resume': resume(); break;
      case 'report': go('report'); break;
      case 'console': go('console'); break;
      case 'next-cycle': go('console'); startRun(); break;
      case 'download-trace': download(`dhansetu-trace-run${S.runNo}.json`, { run: S.runNo, halt: S.halt, trace: S.trace, audit: S.audit }); break;
      case 'download-report': download(`dhansetu-report-run${S.runNo}.json`, { ...S.report, causes: S.report.causes.map(({ code, label, count, amount }) => ({ code, label, count, amount })) }); break;
      case 'recheck': audit('Officer (DWO)', 'schedule.recheck', 'unverified IFSC rows at 06:00'); toast('Re-check <b>scheduled for 06:00</b>'); break;
      case 'reset-memory': S.memory = E.resetMemory(); audit('Officer (DWO)', 'memory.reset', 'seeded with 2 prior cycles for the watch-listed branch'); toast('Memory <b>reset</b>'); go('memory'); break;
    }
  }
  function bindView() {
    const m = $('#main');
    $$('[data-act]', m).forEach(b => b.onclick = () => action(b.dataset.act));
    const rb = $('#run-btn', m); if (rb) rb.onclick = startRun;
    $$('#seg-n button', m).forEach(b => b.onclick = () => { if (['running', 'paused', 'acting'].includes(S.phase)) return; S.opts.n = +b.dataset.n; $$('#seg-n button').forEach(x => x.classList.toggle('on', x === b)); });
    $$('#seg-speed button', m).forEach(b => b.onclick = () => { S.opts.speed = +b.dataset.s; $$('#seg-speed button').forEach(x => x.classList.toggle('on', x === b)); });
    const ti = $('#t-ifsc', m); if (ti) ti.onchange = e => { S.opts.ifscDown = e.target.checked; };
    const td = $('#t-dup', m); if (td) td.onchange = e => { S.opts.dup = e.target.checked; };
  }

  $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.view));
  $('#backdrop').onclick = closeDrawer;
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea')) return;
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'r' || e.key === 'R') startRun();
    if (e.key === '1') go('console');
    if (e.key === '2') go('report');
    if (e.key === '3') go('memory');
  });
  for (const k of S.caps) cap(k);
  go('console');
})();
