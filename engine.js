/* DhanSetu agent engine: synthetic data, sub-agent logic, checks and memory.
   All data is synthetic. IFSC codes, names and IDs are generated and do not refer to real people or branches. */
(function () {
  'use strict';

  // ---------- deterministic RNG ----------
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
  function weighted(r, items, key) {
    let x = r(), acc = 0;
    for (const it of items) { acc += it[key]; if (x < acc) return it; }
    return items[items.length - 1];
  }

  // ---------- reference data (synthetic) ----------
  const CAUSES = [
    { code: 'AADHAAR_NOT_SEEDED', label: 'Aadhaar not seeded', share: 0.46, color: 'navy' },
    { code: 'INVALID_IFSC', label: 'Wrong or old IFSC', share: 0.21, color: 'crimson' },
    { code: 'ACCOUNT_CLOSED', label: 'Account closed', share: 0.12, color: 'rose' },
    { code: 'NAME_MISMATCH', label: 'Name mismatch', share: 0.09, color: 'amber' },
    { code: 'ACCOUNT_FROZEN', label: 'Account frozen or dormant', share: 0.07, color: 'slate' },
    { code: 'NPCI_INACTIVE', label: 'NPCI mapping inactive', share: 0.05, color: 'teal' },
  ];
  const HOT_BRANCH = { ifsc: 'SBIN0001234', bank: 'State Bank of India', branch: 'Bhubaneswar Unit-IV' };
  const BRANCHES = [
    HOT_BRANCH,
    { ifsc: 'SBIN0004417', bank: 'State Bank of India', branch: 'Khordha Town' },
    { ifsc: 'UTBI0KHD221', bank: 'Union Bank of India', branch: 'Jatni' },
    { ifsc: 'PUNB0389100', bank: 'Punjab National Bank', branch: 'Balugaon' },
    { ifsc: 'CNRB0002815', bank: 'Canara Bank', branch: 'Tangi' },
    { ifsc: 'BKID0005142', bank: 'Bank of India', branch: 'Banapur' },
    { ifsc: 'UCBA0000973', bank: 'UCO Bank', branch: 'Begunia' },
    { ifsc: 'IOBA0002204', bank: 'Indian Overseas Bank', branch: 'Bolagarh' },
    { ifsc: 'ODGB0000611', bank: 'Odisha Gramya Bank', branch: 'Chilika' },
    { ifsc: 'UTKS0001048', bank: 'Utkal Grameen Bank', branch: 'Tangi-Chilika' },
    { ifsc: 'BARB0KHORDA', bank: 'Bank of Baroda', branch: 'Khordha Road' },
    { ifsc: 'IDIB000K093', bank: 'Indian Bank', branch: 'Haladiapada' },
  ];
  // old IFSC (merged bank) -> new IFSC. Synthetic, modelled on the 2019-20 bank mergers.
  const MERGED = {};
  const OLD_PREFIX = ['ANDB', 'SYNB', 'ORBC', 'CORP', 'ALLA', 'VIJB'];
  const NEW_PREFIX = { ANDB: 'UBIN', SYNB: 'CNRB', ORBC: 'PUNB', CORP: 'UBIN', ALLA: 'IDIB', VIJB: 'BARB' };

  const FIRST = ['Subhashree', 'Bikash', 'Lipsa', 'Debasish', 'Ananya', 'Rakesh', 'Pooja', 'Manoj', 'Itishree', 'Soumya',
    'Prakash', 'Jyotirmayee', 'Sasmita', 'Ramesh', 'Tapaswini', 'Ashutosh', 'Mamata', 'Sudhir', 'Rashmita', 'Biswajit',
    'Pritam', 'Sanghamitra', 'Satyajit', 'Kalpana', 'Abhishek', 'Monalisa', 'Dibyajyoti', 'Swagatika', 'Chinmay', 'Rojalin',
    'Mohammed Rafique', 'Mohammed Imran', 'Ayesha', 'Sk Sahid', 'Gurpreet', 'Anjali', 'Rohit', 'Sunita', 'Laxmipriya', 'Nirmal'];
  const LAST = ['Mohanty', 'Sahoo', 'Behera', 'Nayak', 'Das', 'Pradhan', 'Patra', 'Mishra', 'Swain', 'Rout', 'Panda',
    'Jena', 'Khan', 'Barik', 'Majhi', 'Senapati', 'Parida', 'Biswal', 'Samal', 'Dash'];

  // ---------- name matching (Jaro-Winkler on normalised names) ----------
  function normName(s) {
    return s.toLowerCase()
      .replace(/\./g, ' ')
      .replace(/\b(md|mohd|mohammad|muhammad)\b/g, 'mohammed')
      .replace(/\bsk\b/g, 'sheikh')
      .replace(/[^a-z ]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function jaro(a, b) {
    if (a === b) return 1;
    const la = a.length, lb = b.length;
    if (!la || !lb) return 0;
    const md = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1);
    const am = new Array(la).fill(false), bm = new Array(lb).fill(false);
    let m = 0;
    for (let i = 0; i < la; i++) {
      for (let j = Math.max(0, i - md); j < Math.min(lb, i + md + 1); j++) {
        if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; m++; break; }
      }
    }
    if (!m) return 0;
    let t = 0, k = 0;
    for (let i = 0; i < la; i++) {
      if (!am[i]) continue;
      while (!bm[k]) k++;
      if (a[i] !== b[k]) t++;
      k++;
    }
    return (m / la + m / lb + (m - t / 2) / m) / 3;
  }
  function jaroWinkler(a, b) {
    const j = jaro(a, b);
    let p = 0;
    while (p < 4 && a[p] && a[p] === b[p]) p++;
    return j + p * 0.1 * (1 - j);
  }
  function nameScore(a, b) { return jaroWinkler(normName(a), normName(b)); }

  function spellingVariant(r, name) {
    const swaps = [[/sh/, 's'], [/ee/, 'i'], [/i$/, 'y'], [/ya/, 'ia'], [/w/, 'v'], [/ti/, 'thi'], [/aa/, 'a'], [/a$/, 'aa']];
    let out = name;
    for (let k = 0; k < 2; k++) { const [re, rep] = pick(r, swaps); out = out.replace(re, rep); }
    if (out === name) out = name.replace(/a/, 'aa');
    return out;
  }
  function abbreviate(r, first, last) {
    if (first.startsWith('Mohammed')) return 'Md. ' + first.split(' ')[1].replace(/que$/, 'q').replace(/ran$/, 'ran') + ' ' + last;
    if (r() < 0.5) return first[0] + '. ' + last;
    return last + ' ' + first; // swapped order
  }

  // ---------- population + failure file ----------
  function makePool(size, seed) {
    const r = rng(seed);
    const pool = [];
    for (let i = 0; i < size; i++) {
      const first = pick(r, FIRST), last = pick(r, LAST);
      pool.push({
        id: 'BEN' + String(240000 + i * 7 + Math.floor(r() * 7)).padStart(7, '0'),
        first, last, name: first + ' ' + last,
        aadhaar: 'XXXX-XXXX-' + String(1000 + Math.floor(r() * 9000)),
        phone: '+91 9' + String(Math.floor(r() * 1e4)).padStart(4, '0') + 'XXXXX',
        lang: r() < 0.7 ? 'Odia' : r() < 0.67 ? 'Hindi' : 'English',
      });
    }
    return pool;
  }

  function generate({ n = 1212, cycle = 1, injectDuplicate = false }) {
    const pool = makePool(Math.max(3000, Math.ceil(n * 2.2)), 4242);
    const r = rng(1000 + cycle * 7919);
    const used = new Set();
    const rows = [];
    const amounts = [1000, 1200, 1500, 1500, 1500, 2000, 2000, 2500];
    // make sure the demo's star case is always present
    const star = pool.find(p => p.first === 'Mohammed Rafique');
    while (rows.length < n) {
      const p = rows.length === 0 && star ? star : pool[Math.floor(r() * pool.length)];
      if (used.has(p.id)) continue;
      used.add(p.id);
      const cause = rows.length === 0 ? CAUSES[3] : weighted(r, CAUSES, 'share');
      const branch = r() < 0.09 ? HOT_BRANCH : pick(r, BRANCHES.slice(1));
      const row = {
        ...p, code: cause.code, amount: pick(r, amounts), ifsc: branch.ifsc, bank: branch.bank, branch: branch.branch,
        bankName: p.name, npciMapped: false, oldIfsc: null, typo: false, variant: null,
      };
      if (cause.code === 'AADHAAR_NOT_SEEDED') row.npciMapped = r() < 0.55;
      if (cause.code === 'INVALID_IFSC') {
        if (r() < 0.66) {
          const op = pick(r, OLD_PREFIX);
          const old = op + '0' + String(Math.floor(r() * 1e6)).padStart(6, '0');
          const nw = NEW_PREFIX[op] + '0' + String(Math.floor(r() * 1e6)).padStart(6, '0');
          MERGED[old] = nw;
          row.oldIfsc = old; row.ifsc = old; row.newIfsc = nw;
        } else {
          row.typo = true; row.ifsc = branch.ifsc.slice(0, 7) + 'X' + branch.ifsc.slice(8);
        }
      }
      if (cause.code === 'NAME_MISMATCH') {
        if (rows.length === 0) { row.bankName = 'Md. Rafiq ' + p.last; row.variant = 'abbrev'; }
        else {
          const x = r();
          if (x < 0.45) { row.bankName = spellingVariant(r, p.first) + ' ' + p.last; row.variant = 'spelling'; }
          else if (x < 0.8) { row.bankName = abbreviate(r, p.first, p.last); row.variant = 'abbrev'; }
          else { const q = pick(r, pool); row.bankName = q.first + ' ' + pick(r, LAST); row.variant = 'different'; }
        }
      }
      rows.push(row);
    }
    if (injectDuplicate) rows.splice(Math.floor(n / 2), 0, { ...rows[7] });
    return rows;
  }

  // ---------- cached IFSC master (used when the live API is down) ----------
  function cachedMasterHas(oldIfsc) {
    // the cached master is a few months old: it knows about ~60% of merged-branch remaps
    let h = 0; for (const c of oldIfsc) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h % 10 < 6;
  }

  // ---------- sub-agents ----------
  function classify(rows) {
    const by = {};
    for (const c of CAUSES) by[c.code] = { ...c, count: 0, amount: 0 };
    for (const r of rows) { by[r.code].count++; by[r.code].amount += r.amount; }
    return CAUSES.map(c => by[c.code]);
  }

  function verify(rows, { ifscDown = false, memory }) {
    const out = { requeue: [], ifscFix: [], nameFix: [], notify: [], judgement: [], unverified: [], escalate: [], reusedDecisions: 0, skippedSms: 0 };
    for (const r of rows) {
      switch (r.code) {
        case 'AADHAAR_NOT_SEEDED':
          if (r.npciMapped) { r.route = 'requeue'; r.fix = 'Pay to the Aadhaar-mapped account (NPCI mapper)'; out.requeue.push(r); }
          else { r.route = 'notify'; r.fix = 'Ask citizen to seed Aadhaar at the bank'; out.notify.push(r); }
          break;
        case 'INVALID_IFSC':
          if (r.typo) { r.route = 'escalate'; r.fix = 'IFSC is malformed and cannot be inferred safely'; out.escalate.push(r); }
          else if (ifscDown && !cachedMasterHas(r.oldIfsc)) { r.route = 'unverified'; r.fix = 'IFSC API down and not in cached master'; out.unverified.push(r); }
          else { r.route = 'ifscFix'; r.fix = `Remap merged-bank IFSC ${r.oldIfsc} → ${r.newIfsc}`; out.ifscFix.push(r); }
          break;
        case 'NAME_MISMATCH': {
          r.score = nameScore(r.name, r.bankName);
          const key = normName(r.name) + '|' + normName(r.bankName);
          const past = memory && memory.decisions[key];
          if (past) {
            out.reusedDecisions++;
            if (past === 'same') { r.route = 'nameFix'; r.fix = 'Past officer decision: same person'; out.nameFix.push(r); }
            else { r.route = 'escalate'; r.fix = 'Past officer decision: different person'; out.escalate.push(r); }
          } else if (r.score >= 0.92) { r.route = 'nameFix'; r.fix = 'Spelling variant; align bank name to scheme record'; out.nameFix.push(r); }
          else if (r.score >= 0.7) { r.route = 'judgement'; r.fix = 'Ambiguous: needs officer judgement'; out.judgement.push(r); }
          else { r.route = 'escalate'; r.fix = 'Names do not match: possible wrong account'; out.escalate.push(r); }
          break;
        }
        case 'ACCOUNT_CLOSED': r.route = 'notify'; r.fix = 'Ask citizen to share an active account'; out.notify.push(r); break;
        case 'ACCOUNT_FROZEN': r.route = 'notify'; r.fix = 'Ask citizen to complete re-KYC'; out.notify.push(r); break;
        default: r.route = 'notify'; r.fix = 'Ask citizen to re-seed Aadhaar with NPCI'; out.notify.push(r);
      }
      if (r.route === 'notify' && memory && memory.notified.includes(r.id)) { r.skipSms = true; out.skippedSms++; }
    }
    return out;
  }

  const sum = a => a.reduce((s, r) => s + r.amount, 0);
  const CAP = 500000;

  function draft(v) {
    const batches = [];
    const mk = (id, tools, title, rows, why, kind) => {
      if (!rows.length) return;
      const amount = kind === 'money' ? sum(rows) : 0;
      batches.push({ id, tools, title, rows, count: rows.length, amount, why, kind, cosign: amount > CAP, state: 'pending' });
    };
    mk('B1', ['re_queue_payment'], 'Re-send to the Aadhaar-mapped account', v.requeue,
      'The NPCI mapper shows each citizen\'s Aadhaar is now linked to an active account. Payment moves via the Aadhaar Payment Bridge.', 'money');
    mk('B2', ['update_bank_details', 're_queue_payment'], 'Fix merged-bank IFSC and re-send', v.ifscFix,
      'The old IFSC belongs to a merged bank. The verified new IFSC is filled in and the payment is re-queued.', 'money');
    mk('B3', ['update_bank_details', 're_queue_payment'], 'Align spelling of bank name and re-send', v.nameFix,
      'Name-match score ≥ 0.92 (spelling variant only) or a past officer decision. Bank name is aligned to the scheme record.', 'money');
    const sms = v.notify.filter(r => !r.skipSms);
    mk('B4', ['send_sms_batch'], 'Tell citizens what to do, in their language', sms,
      'Each citizen gets one SMS that says why the money stopped and the single step that fixes it.', 'message');
    return batches;
  }

  function reconcile(rows, v) {
    const ids = new Set(rows.map(r => r.id));
    const dup = rows.length - ids.size;
    const buckets = ['requeue', 'ifscFix', 'nameFix', 'notify', 'judgement', 'unverified', 'escalate'];
    const accounted = buckets.reduce((s, b) => s + v[b].length, 0);
    const accAmt = buckets.reduce((s, b) => s + sum(v[b]), 0);
    const uniqAmt = (() => { const seen = new Set(); let s = 0; for (const r of rows) { if (!seen.has(r.id)) { seen.add(r.id); s += r.amount; } } return s; })();
    const ok = dup === 0 && accounted === ids.size && accAmt === uniqAmt;
    return { ok, dup, failed: rows.length, unique: ids.size, accounted, accAmt, uniqAmt };
  }

  // ---------- memory (persists between runs) ----------
  const KEY = 'dhansetu.memory.v1';
  function freshMemory() {
    return { cycle: 0, branches: { [HOT_BRANCH.ifsc]: { name: HOT_BRANCH.branch, bank: HOT_BRANCH.bank, streak: 2, total: 214 } }, decisions: {}, notified: [], runs: [] };
  }
  function loadMemory() { try { return JSON.parse(localStorage.getItem(KEY)) || freshMemory(); } catch (e) { return freshMemory(); } }
  function saveMemory(m) { localStorage.setItem(KEY, JSON.stringify(m)); }
  function resetMemory() { localStorage.removeItem(KEY); return freshMemory(); }

  function branchStats(rows) {
    const by = {};
    for (const r of rows) {
      const k = r.oldIfsc ? null : r.ifsc;
      if (!k || r.typo) continue;
      by[k] = by[k] || { ifsc: k, bank: r.bank, branch: r.branch, count: 0 };
      by[k].count++;
    }
    return Object.values(by).sort((a, b) => b.count - a.count);
  }

  function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0'); }

  window.Engine = { CAUSES, HOT_BRANCH, CAP, generate, classify, verify, draft, reconcile, nameScore, normName, loadMemory, saveMemory, resetMemory, branchStats, sum, hash };
})();
