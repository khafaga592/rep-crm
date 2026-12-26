#!/usr/bin/env node
/**
 * إنشاء حسابات الدخول الحقيقية (Supabase Auth) وربطها بالملفات الشخصية.
 *
 * التشغيل:
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   TEMP_PASSWORD=... \
 *   node scripts/create-users.mjs db/users.csv
 *
 * ملاحظات مهمة:
 * - مفتاح service_role لا يُحفظ في أي ملف ولا يُكتب في الكود؛ يُقرأ من البيئة فقط.
 * - السكربت آمن للتكرار: لو الإيميل موجود بيتخطاه ويحدّث الملف الشخصي فقط.
 * - كلمة السر المؤقتة تُطبع في ملف credentials.csv (للتوزيع على المناديب) — امسحه بعد التوزيع.
 * - بديل بدون كلمات سر: شغّله بـ --invite لإرسال دعوة بالبريد لكل مستخدم.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const csvPath = args.find(a => !a.startsWith('--')) || 'db/users.csv';
const invite = args.includes('--invite');
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tempPassword = process.env.TEMP_PASSWORD || 'RepCoach!' + Math.random().toString(36).slice(2, 8);

if (!url || !key) {
  console.error('لازم SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY في البيئة.');
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const header = rows.shift().map(h => h.trim());
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] || '').trim()])));
}

const api = (p, opt = {}) => fetch(url.replace(/\/$/, '') + p, {
  ...opt,
  headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(opt.headers || {}) }
}).then(async r => {
  const body = await r.text();
  let json = null; try { json = JSON.parse(body); } catch { /* text */ }
  if (!r.ok) throw new Error(`${r.status} ${p}: ${body.slice(0, 300)}`);
  return json;
});

const users = parseCsv(fs.readFileSync(csvPath, 'utf8'));
console.log(`قرأت ${users.length} مستخدمًا من ${csvPath}`);

// 1) إنشاء/جلب مستخدمي Auth
const byEmail = {};
for (const u of users) {
  const email = (u.email || '').toLowerCase();
  if (!email) { console.warn('سطر بدون إيميل، اتجاهل:', u.full_name); continue; }
  try {
    let existing = null;
    const list = await api('/auth/v1/admin/users?page=1&per_page=200');
    existing = (list.users || []).find(x => (x.email || '').toLowerCase() === email);
    if (existing) {
      byEmail[email] = existing.id;
      console.log('موجود:', email);
      continue;
    }
    let created;
    if (invite) {
      created = await api('/auth/v1/invite', { method: 'POST', body: JSON.stringify({ email }) });
    } else {
      created = await api('/auth/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({ email, password: tempPassword, email_confirm: true })
      });
    }
    byEmail[email] = created.id;
    console.log('أُنشئ:', email);
  } catch (e) {
    console.error('فشل', email, e.message);
  }
}

// 2) المناطق — تُنشأ لو مش موجودة (أسماء Live Rep إنجليزية)
const wantedAreas = [...new Set(users.map(u => (u.area || '').trim()).filter(Boolean))];
await api('/rest/v1/areas?on_conflict=name', {
  method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' },
  body: JSON.stringify(wantedAreas.map(name => ({ name })))
});
const areas = await api('/rest/v1/areas?select=id,name');
const areaId = name => (areas.find(a => a.name === (name || '').trim()) || {}).id || null;

// 3) الملفات الشخصية (مرحلتين: بدون مدير، ثم بالمدير)
for (const u of users) {
  const email = (u.email || '').toLowerCase();
  const id = byEmail[email];
  if (!id) continue;
  await api('/rest/v1/profiles?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      id, full_name: u.full_name, role: u.role || 'rep', phone: u.phone || null,
      email, area_id: areaId(u.area), active: true
    })
  });
}
for (const u of users) {
  const email = (u.email || '').toLowerCase();
  const id = byEmail[email];
  const mgr = byEmail[(u.manager_email || '').toLowerCase()];
  if (!id || !mgr) continue;
  await api(`/rest/v1/profiles?id=eq.${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ manager_id: mgr })
  });
}

// 4) ملف بيانات الدخول للتوزيع
if (!invite) {
  const out = path.resolve('credentials.csv');
  fs.writeFileSync('\uFEFF' + 'full_name,email,password\n' +
    users.filter(u => byEmail[(u.email || '').toLowerCase()])
      .map(u => `${u.full_name},${u.email},${tempPassword}`).join('\n'), 'utf8');
  console.log(`\nكلمة السر المؤقتة لكل الحسابات: ${tempPassword}`);
  console.log(`ملف التوزيع: ${out}  ← وزّعه ثم امسحه، واطلب من كل مندوب يغيّر كلمة السر.`);
}
console.log('تم.');
