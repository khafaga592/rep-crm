#!/usr/bin/env node
/**
 * مطابقة قائمة Live Rep مع النظام — تقرير قبل أي استيراد.
 * لا بيكتب أي حاجة في قاعدة البيانات ولا بيعدّل أي ملف.
 *
 *   node scripts/reconcile.mjs /downloads/avento_live_rep_accounts.csv /downloads/avento_live_rep_roster.csv db/users.csv
 */
import fs from 'node:fs';

const [,, accountsPath, rosterPath, usersPath = 'db/users.csv'] = process.argv;
if (!accountsPath || !rosterPath) {
  console.error('usage: node scripts/reconcile.mjs <accounts.csv> <roster.csv> [users.csv]');
  process.exit(1);
}

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const header = rows.shift().map(h => h.trim().replace(/^\uFEFF/, ''));
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] || '').trim()])));
}

const norm = s => String(s || '').toLowerCase().replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^a-z\u0621-\u064A0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const accounts = parseCsv(fs.readFileSync(accountsPath, 'utf8'));
const roster = parseCsv(fs.readFileSync(rosterPath, 'utf8'));
const users = parseCsv(fs.readFileSync(usersPath, 'utf8'));

const out = { files: { accountsPath, rosterPath, usersPath }, rows: accounts.length };

/* ---------- الحسابات ---------- */
const byId = new Map(), names = new Map();
const typeById = new Map(), rowsByType = {};
let noOwner = 0, noLine = 0, noSpecialty = 0, noType = 0;
const ownersByAccount = new Map();
for (const r of accounts) {
  const id = r.account_id || r.account_name;
  const name = r.account_name;
  if (!r.employee) noOwner++;
  if (!r.account_line) noLine++;
  if (!r.specialty) noSpecialty++;
  if (!r.account_type) noType++;
  byId.set(id, (byId.get(id) || 0) + 1);
  typeById.set(id, r.account_type);
  rowsByType[r.account_type || '(فاضي)'] = (rowsByType[r.account_type || '(فاضي)'] || 0) + 1;
  const key = norm(name);
  if (!names.has(key)) names.set(key, new Set());
  names.get(key).add(id);
  if (!ownersByAccount.has(id)) ownersByAccount.set(id, new Set());
  if (r.employee) ownersByAccount.get(id).add(r.employee);
}
out.accounts = {
  rows: accounts.length,
  distinctIds: byId.size,
  distinctNames: names.size,
  rowsByType,
  accountsByType: [...typeById.values()].reduce((a, t) => (a[t || '(فاضي)'] = (a[t || '(فاضي)'] || 0) + 1, a), {}),
  rowsWithoutEmployee: noOwner,
  rowsWithoutLine: noLine,
  rowsWithoutSpecialty: noSpecialty,
  rowsWithoutType: noType
};
out.duplicateNames = [...names.entries()].filter(([, ids]) => ids.size > 1)
  .map(([n, ids]) => ({ name: n, ids: [...ids] }));
out.multiOwnerAccounts = [...ownersByAccount.entries()].filter(([, s]) => s.size > 1).length;
out.accountsWithoutOwner = [...ownersByAccount.entries()].filter(([, s]) => s.size === 0).length;

/* ---------- الموظفون ---------- */
const csvEmployees = new Map();
for (const r of accounts) {
  if (!r.employee) continue;
  const k = norm(r.employee);
  if (!csvEmployees.has(k)) csvEmployees.set(k, { name: r.employee, title: r.employee_role_title, manager: r.direct_manager, rows: 0, accounts: new Set(), area: r.employee_area, lines: r.employee_lines });
  const e = csvEmployees.get(k);
  e.rows++;
  e.accounts.add(r.account_id || r.account_name);
}
out.employees = {
  inAccountsCsv: csvEmployees.size,
  inRoster: roster.length,
  rosterNotInAccounts: roster.filter(p => !csvEmployees.has(norm(p.employee))).map(p => p.employee),
  accountsNotInRoster: [...csvEmployees.values()].filter(e => !roster.some(p => norm(p.employee) === norm(e.name))).map(e => e.name)
};
out.perEmployee = [...csvEmployees.values()].map(e => ({ name: e.name, title: e.title, rows: e.rows, accounts: e.accounts.size }))
  .sort((a, b) => b.rows - a.rows);

/* ---------- مطابقة الموظفين مع users.csv ---------- */
const userIndex = new Map();
for (const u of users) {
  userIndex.set(norm(u.full_name), u);
  if (u.email) userIndex.set(norm(u.email), u);
}
const matched = [], unmatched = [];
for (const p of roster) {
  const u = userIndex.get(norm(p.employee));
  if (u) matched.push({ roster: p.employee, user: u.full_name, role: u.role }); else unmatched.push(p.employee);
}
out.matching = { matched: matched.length, unmatched, matchedRows: matched };

/* ---------- الأدوار ---------- */
const titleCount = {};
for (const p of roster) titleCount[p.live_rep_role_title] = (titleCount[p.live_rep_role_title] || 0) + 1;
const MAP = {
  'CEO': 'admin',
  'BUM': 'manager',
  'Sales Manager': 'manager',
  'District Manager': 'supervisor',
  'Medical Rep': 'rep',
  'Sales Rep': 'rep',
  'Marketing Manager': 'manager (بدون فريق — يحتاج قرار)',
  'Assistant Product Manager': 'manager (بدون فريق — يحتاج قرار)'
};
out.titles = Object.entries(titleCount).map(([t, n]) => ({ title: t, count: n, proposedRole: MAP[t] || null }));
out.unmappedTitles = out.titles.filter(t => !t.proposedRole).map(t => t.title);

/* ---------- الخطوط والتخصصات ---------- */
const lines = new Set();
for (const r of accounts) {
  (r.account_line || '').split(',').forEach(part => {
    const m = part.match(/^\s*(.+?)\s*\[(.*?)\]/);
    if (m) lines.add(m[1].trim());
  });
}
out.linesInData = [...lines];
out.cycles = [...new Set(accounts.map(r => r.cycle).filter(Boolean))];
out.categories = [...new Set(accounts.map(r => r.account_category).filter(Boolean))].slice(0, 40);

console.log(JSON.stringify(out, null, 2));
fs.writeFileSync('/tmp/reconcile-report.json', JSON.stringify(out, null, 2), 'utf8');
