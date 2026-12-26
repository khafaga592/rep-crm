#!/usr/bin/env node
/**
 * تحويل قائمة حسابات Live Rep (CSV) إلى SQL جاهز للاستيراد في Supabase.
 *
 * التشغيل:
 *   node scripts/csv-to-sql.mjs avento-accounts.csv db/010_import_accounts.sql
 *
 * بيتعرف على أسماء الأعمدة العربية والإنجليزية تلقائيًا:
 *   employee | rep | user | المندوب | الموظف
 *   account  | account_name | الحساب | اسم الحساب | الصيدلية
 *   type     | account_type | النوع | نوع الحساب            (PM / PH / AM)
 *   class    | class | الفئة | التصنيف                      (A+ / A / B / C)
 *   area     | area_name | المنطقة | الإقليم
 *   line     | line_name | الخط | خط البيع
 *   freq     | frequency | التكرار | درجة التكرار
 *   address  | العنوان
 *   lat, lng | خط العرض / خط الطول
 *   code     | external_code | كود الحساب
 *   physician| doctor | الطبيب | اسم الطبيب
 *   specialty| التخصص
 *
 * المخرجات: ملف SQL واحد قابل للتشغيل في Supabase SQL Editor، وآمن للتكرار.
 */
import fs from 'node:fs';

const [, , inFile, outFile = 'db/010_import_accounts.sql'] = process.argv;
if (!inFile) { console.error('usage: node scripts/csv-to-sql.mjs <input.csv> [out.sql]'); process.exit(1); }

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

const ALIASES = {
  employee: ['employee', 'rep', 'user', 'username', 'sales_rep', 'المندوب', 'الموظف', 'اسم المندوب', 'المستخدم'],
  account: ['account', 'account_name', 'customer', 'name', 'الحساب', 'اسم الحساب', 'الصيدلية', 'العميل'],
  type: ['type', 'account_type', 'النوع', 'نوع الحساب', 'فئة الحساب'],
  cls: ['class', 'الفئة', 'التصنيف', 'درجة'],
  area: ['area', 'area_name', 'region', 'المنطقة', 'الإقليم', 'منطقة'],
  line: ['line', 'line_name', 'خط', 'الخط', 'خط البيع'],
  freq: ['freq', 'frequency', 'التكرار', 'درجة التكرار'],
  address: ['address', 'العنوان'],
  lat: ['lat', 'latitude', 'خط العرض'],
  lng: ['lng', 'lon', 'long', 'longitude', 'خط الطول'],
  code: ['code', 'external_code', 'كود', 'كود الحساب'],
  physician: ['physician', 'doctor', 'الطبيب', 'اسم الطبيب'],
  specialty: ['specialty', 'speciality', 'التخصص'],
  phone: ['phone', 'mobile', 'الهاتف', 'الموبايل']
};

function pick(row, key) {
  for (const a of ALIASES[key]) {
    const k = Object.keys(row).find(x => x.trim().toLowerCase() === a.toLowerCase());
    if (k && row[k]) return row[k];
  }
  return '';
}
const q = s => `'${String(s == null ? '' : s).replace(/'/g, "''")}'`;
const num = v => (v === '' || isNaN(Number(v)) ? 'null' : String(Number(v)));

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) | 0; }
  return Math.abs(h).toString(36);
}

const rows = parseCsv(fs.readFileSync(inFile, 'utf8'));
console.log(`قرأت ${rows.length} سطرًا`);

const areas = new Set(), lines = new Set(), accounts = new Map(), physicians = [];
let missingEmployee = 0, missingAccount = 0;

for (const r of rows) {
  const accName = pick(r, 'account');
  const emp = pick(r, 'employee');
  if (!accName) { missingAccount++; continue; }
  if (!emp) missingEmployee++;
  const area = pick(r, 'area') || 'غير محدد';
  const type = (pick(r, 'type') || 'PM').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || 'PM';
  const clsRaw = (pick(r, 'cls') || 'B').toUpperCase().replace(' ', '');
  const cls = ['A+', 'A', 'B', 'C'].includes(clsRaw) ? clsRaw : 'B';
  const line = pick(r, 'line');
  const code = pick(r, 'code') || 'LR-' + hash(accName + '|' + area);
  areas.add(area);
  if (line) lines.add(line);
  if (!accounts.has(code)) {
    accounts.set(code, {
      name: accName, type: ['PM', 'PH', 'AM'].includes(type) ? type : 'PM', cls, area,
      address: pick(r, 'address'), lat: pick(r, 'lat'), lng: pick(r, 'lng'),
      lines: new Map(), owners: new Set()
    });
  }
  const a = accounts.get(code);
  if (emp) a.owners.add(emp);
  if (line) {
    const f = Number(pick(r, 'freq')) || ({ 'A+': 8, A: 6, B: 4, C: 2 })[cls];
    a.lines.set(line, f);
  }
  const doc = pick(r, 'physician');
  if (doc) physicians.push({ code, name: doc, specialty: pick(r, 'specialty'), phone: pick(r, 'phone') });
}

const out = [];
out.push('-- مولّد تلقائيًا من scripts/csv-to-sql.mjs — آمن للتكرار');
out.push('begin;');
out.push('insert into areas (name) select v from (values ' + [...areas].map(a => `(${q(a)})`).join(',') + ') t(v) where not exists (select 1 from areas where areas.name = t.v);');
out.push('insert into lines (name) select v from (values ' + [...lines].map(l => `(${q(l)})`).join(',') + ') t(v) where not exists (select 1 from lines where lines.name = t.v);');

let i = 0;
for (const [code, a] of accounts) {
  i++;
  const v = `imp${i}`;
  out.push(`with ${v} as (
  insert into accounts (name, type, class, area_id, address, lat, lng, external_code)
  values (${q(a.name)}, ${q(a.type)}::account_type, ${q(a.cls)}::account_class,
          (select id from areas where name = ${q(a.area)} limit 1),
          ${q(a.address)}, ${num(a.lat)}, ${num(a.lng)}, ${q(code)})
  on conflict (external_code) do update set name = excluded.name, type = excluded.type,
    class = excluded.class, area_id = excluded.area_id, address = excluded.address,
    lat = coalesce(excluded.lat, accounts.lat), lng = coalesce(excluded.lng, accounts.lng)
  returning id)
select 1;`);
  out.push(out.pop());
  for (const [line, freq] of a.lines) {
    out.push(`insert into account_lines (account_id, line_id, freq_per_cycle)
select a.id, l.id, ${freq} from accounts a, lines l
where a.external_code = ${q(code)} and l.name = ${q(line)}
on conflict (account_id, line_id) do update set freq_per_cycle = excluded.freq_per_cycle;`);
  }
  for (const owner of a.owners) {
    out.push(`insert into account_owners (account_id, profile_id)
select a.id, p.id from accounts a, profiles p
where a.external_code = ${q(code)} and (p.full_name = ${q(owner)} or p.email = ${q(owner)})
on conflict do nothing;`);
  }
}
for (const d of physicians) {
  out.push(`insert into physicians (account_id, full_name, specialty, phone)
select a.id, ${q(d.name)}, ${q(d.specialty)}, ${q(d.phone)} from accounts a
where a.external_code = ${q(d.code)}
  and not exists (select 1 from physicians ph where ph.account_id = a.id and ph.full_name = ${q(d.name)});`);
}
out.push('commit;');
fs.writeFileSync(outFile, out.join('\n'), 'utf8');

console.log(`حسابات: ${accounts.size} · مناطق: ${areas.size} · خطوط: ${lines.size} · أطباء: ${physicians.length}`);
if (missingEmployee) console.log(`تحذير: ${missingEmployee} سطر بدون مندوب — الحساب هيتضاف بدون إسناد.`);
if (missingAccount) console.log(`تحذير: ${missingAccount} سطر بدون اسم حساب — اتجاهل.`);
console.log('الملف:', outFile);
