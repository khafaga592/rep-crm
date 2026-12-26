#!/usr/bin/env node
/**
 * تنفيذ كل الميجريشن على مشروع Supabase عبر Management API.
 * محتاج توكن شخصي (Personal Access Token) وref المشروع.
 *
 *   SUPABASE_PAT=sbp_xxx PROJECT_REF=abcdefghijklm \
 *   node scripts/setup-cloud.mjs            # مخطط + أمان + بيانات أساسية + فحص
 *   ... --with-import                       # + استيراد حسابات Live Rep
 *
 * المفاتيح بتتكتب في /tmp/sec/supabase.env (صلاحية 600) ومش بتتطبع.
 */
import fs from 'node:fs';
import path from 'node:path';

const PAT = process.env.SUPABASE_PAT;
const REF = process.env.PROJECT_REF;
const withImport = process.argv.includes('--with-import');
if (!PAT || !REF) { console.error('محتاج SUPABASE_PAT و PROJECT_REF'); process.exit(1); }

const API = 'https://api.supabase.com/v1';
const headers = { Authorization: `Bearer ${PAT}`, 'Content-Type': 'application/json' };

async function api(p, opt = {}) {
  const r = await fetch(API + p, { ...opt, headers: { ...headers, ...(opt.headers || {}) } });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* نص */ }
  if (!r.ok) throw new Error(`${r.status} ${p}: ${text.slice(0, 400)}`);
  return json;
}

async function runSql(label, sql) {
  process.stdout.write(`→ ${label} … `);
  const res = await api(`/projects/${REF}/database/query`, {
    method: 'POST', body: JSON.stringify({ query: sql })
  });
  console.log('تم');
  return res;
}

(async () => {
  // 1) التأكد إن المشروع موجود ومتاح
  const project = await api(`/projects/${REF}`);
  console.log(`المشروع: ${project.name} · ${project.region} · ${project.status}`);

  // 2) الملفات بالترتيب
  const files = [
    ['المخطط', 'db/001_schema.sql'],
    ['الأمان (RLS)', 'db/002_rls.sql'],
    ['البيانات الأساسية', 'db/003_seed_master.sql']
  ];
  if (withImport) files.push(['حسابات Live Rep', 'db/import/010_import_accounts.sql']);

  for (const [label, file] of files) {
    const sql = fs.readFileSync(path.resolve(file), 'utf8');
    await runSql(`${label} (${file})`, sql);
  }

  // 3) فحص المطابقة
  const checks = fs.readFileSync(path.resolve('db/005_reconcile_checks.sql'), 'utf8');
  const result = await runSql('فحص المطابقة', checks);
  const rows = Array.isArray(result) ? result : (result && result.result) || [];
  console.log('\nالبند | المتوقع | الفعلي | الحالة');
  for (const r of rows) console.log(`${r.item} | ${r.expected} | ${r.actual} | ${r.status}`);
  const fails = rows.filter(r => r.status === 'FAIL');
  if (fails.length) console.log(`\n⚠ ${fails.length} بند لم يطابق`);

  // 4) المفاتيح (تُحفظ، لا تُطبع)
  const keys = await api(`/projects/${REF}/api-keys`);
  const anon = (keys.find(k => k.name === 'anon' || k.type === 'anon') || {}).api_key;
  const service = (keys.find(k => k.name === 'service_role' || k.type === 'service_role') || {}).api_key;
  fs.mkdirSync('/tmp/sec', { recursive: true });
  fs.writeFileSync('/tmp/sec/supabase.env',
    `SUPABASE_URL=https://${REF}.supabase.co\nSUPABASE_ANON_KEY=${anon}\nSUPABASE_SERVICE_ROLE_KEY=${service}\n`, { mode: 0o600 });
  console.log(`\nالمفاتيح اتحفظت في /tmp/sec/supabase.env (anon ${anon ? 'موجود' : 'ناقص'} · service_role ${service ? 'موجود' : 'ناقص'})`);
  console.log('الخطوة التالية: npm run users ثم npm run verify');
})().catch(e => { console.error('\nفشل:', e.message); process.exit(1); });
