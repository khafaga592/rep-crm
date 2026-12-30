#!/usr/bin/env node
/**
 * يولّد كلمة سر مؤقتة قوية ومختلفة لكل مستخدم، ويضبطها في Supabase Auth،
 * ويكتب credentials.csv (الاسم، الدور، اسم الدخول، كلمة السر المؤقتة) للتوزيع.
 * ما بيطبعش أي كلمة سر في الطرفية.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/rotate-passwords.mjs db/roster.local.csv
 */
import fs from 'node:fs';
import crypto from 'node:crypto';

const file = process.argv[2] || 'db/roster.local.csv';
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('محتاج SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
function password(len = 14) {
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHA[crypto.randomInt(ALPHA.length)];
  return s.slice(0, 4) + '-' + s.slice(4, 9) + '-' + s.slice(9);
}

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const header = rows.shift().map(h => h.trim().replace(/^\uFEFF/, ''));
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] || '').trim()])));
}

const api = (p, opt = {}) => fetch(url.replace(/\/$/, '') + p, {
  ...opt,
  headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(opt.headers || {}) }
}).then(async r => {
  const body = await r.text();
  let j = null; try { j = JSON.parse(body); } catch { /* نص */ }
  if (!r.ok) throw new Error(`${r.status} ${p}: ${body.slice(0, 200)}`);
  return j;
});

const users = parseCsv(fs.readFileSync(file, 'utf8'));
const list = await api('/auth/v1/admin/users?page=1&per_page=200');
const byEmail = new Map((list.users || []).map(u => [(u.email || '').toLowerCase(), u.id]));

const out = [];
for (const u of users) {
  const email = (u.email || '').toLowerCase();
  const id = byEmail.get(email);
  if (!id) { console.error('مش موجود في Auth:', email); continue; }
  const pw = password();
  await api(`/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ password: pw, email_confirm: true }) });
  out.push({ name: u.full_name, role: u.role, email, password: pw });
  process.stdout.write('.');
}
console.log(`\nاتغيّرت كلمات السر لـ ${out.length} حسابًا.`);

const header = 'full_name,role,username,temp_password\n';
const csv = header + out.map(o => [o.name, o.role, o.email, o.password]
  .map(v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join(',')).join('\n');
fs.writeFileSync('credentials.csv', '\uFEFF' + csv + '\n', 'utf8');
fs.chmodSync('credentials.csv', 0o600);
console.log('ملف التوزيع: credentials.csv (صلاحية 600)');
