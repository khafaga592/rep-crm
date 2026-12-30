#!/usr/bin/env node
/**
 * تحويل تصدير Live Rep (حسابات + فريق) إلى SQL للاستيراد في Supabase.
 *
 *   node scripts/csv-to-sql.mjs avento_accounts.csv db/010_import_accounts.sql \
 *        [--roster avento_roster.csv] [--area-from-employee]
 *
 * بيتعامل مع أعمدة Live Rep الحقيقية:
 *   employee, employee_role_title, direct_manager, employee_area, employee_lines,
 *   account_id, account_name, account_type, account_category, account_line, specialty, cycle
 *
 * قواعد مهمة:
 * - المالك (account_owners) بيتحدد من صفوف المناديب فقط (Medical Rep / Sales Rep).
 *   صفوف المديرين في التصدير بتكرر كل الحسابات، فلو استوردناها كلها كل مندوب هيشوف كل حاجة.
 * - التكرار في account_line ("Line 1[A], Line 1[A]") مش تكرار زيارات — هو تكرار بسبب التخصصات.
 *   التكرار الحقيقي بيتحسب من فئة الحساب: A+ 8، A 6، B 4، C 2.
 * - account_id في Live Rep بيبقى external_code، فإعادة التشغيل آمنة.
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const inFile = args[0];
const outFile = args[1] || 'db/010_import_accounts.sql';
const rosterIdx = args.indexOf('--roster');
const rosterPath = rosterIdx >= 0 ? args[rosterIdx + 1] : null;
const areaFromEmployee = args.includes('--area-from-employee');
if (!inFile) { console.error('usage: node scripts/csv-to-sql.mjs <accounts.csv> [out.sql] [--roster r.csv]'); process.exit(1); }

const REP_TITLES = new Set(['Medical Rep', 'Sales Rep']);
const FREQ = { 'A+': 8, 'A': 6, 'B': 4, 'C': 2 };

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

const rows = parseCsv(fs.readFileSync(inFile, 'utf8'));
console.log(`قرأت ${rows.length} سطرًا`);

const accounts = new Map();     // account_id -> account
const owners = new Map();       // account_id -> Set(rep name)
const lines = new Set();
const specialtiesByAccount = new Map();
let repRows = 0, managerRows = 0, unmatchedType = 0;

function parseLineField(field) {
  const out = [];
  for (const part of String(field || '').split(',')) {
    const m = part.match(/^\s*(.+?)\s*\[(.*?)\]\s*$/);
    if (m) out.push({ line: m[1].trim(), cls: m[2].trim() });
  }
  return out;
}

for (const r of rows) {
  const id = r.account_id || '';
  const name = r.account_name || '';
  if (!id || !name) continue;
  const isRep = REP_TITLES.has(r.employee_role_title);
  if (isRep) repRows++; else managerRows++;

  if (!accounts.has(id)) {
    const parsed = parseLineField(r.account_line);
    const cls = (parsed[0] && parsed[0].cls) || 'B';
    accounts.set(id, {
      code: id,
      name,
      type: ['PM', 'PH', 'AM'].includes(r.account_type) ? r.account_type : (unmatchedType++, 'PM'),
      cls: ['A+', 'A', 'B', 'C'].includes(cls) ? cls : 'B',
      area: areaFromEmployee ? String(r.employee_area || '').split(',')[0].trim() : null,
      category: r.account_category || null,
      cycle: r.cycle || null,
      lineSet: new Set(parsed.map(p => p.line))
    });
    specialtiesByAccount.set(id, new Set());
  }
  const acc = accounts.get(id);
  parseLineField(r.account_line).forEach(p => { acc.lineSet.add(p.line); lines.add(p.line); });
  String(r.specialty || '').split(',').map(s => s.trim()).filter(Boolean).forEach(s => specialtiesByAccount.get(id).add(s));
  if (isRep && r.employee) {
    if (!owners.has(id)) owners.set(id, new Set());
    owners.get(id).add(r.employee);
  }
}

const accList = [...accounts.values()].map(a => ({
  code: a.code, name: a.name, type: a.type, cls: a.cls, area: a.area, category: a.category,
  lines: [...a.lineSet], freq: FREQ[a.cls],
  specialities: [...(specialtiesByAccount.get(a.code) || [])]
}));
const ownerList = [];
for (const [code, set] of owners) for (const rep of set) ownerList.push({ code, rep });

const q = s => `'${String(s == null ? '' : s).replace(/'/g, "''")}'`;
const sql = [];
sql.push('-- مولّد بواسطة scripts/csv-to-sql.mjs — آمن للتكرار (external_code)');
sql.push('begin;');
sql.push('create temp table _acc (code text, name text, type text, cls text, area text, lines text[], freq int, specialities text[], category text) on commit drop;');
sql.push('insert into _acc select * from json_to_recordset($json$' + JSON.stringify(accList) + '$json$::json) as x(code text, name text, type text, cls text, area text, lines text[], freq int, specialities text[], category text);');
sql.push('create temp table _own (code text, rep text) on commit drop;');
sql.push('insert into _own select * from json_to_recordset($json$' + JSON.stringify(ownerList) + '$json$::json) as x(code text, rep text);');
sql.push('');
sql.push('-- 1) الخطوط');
sql.push(`insert into lines (name) select v from unnest(array[${[...lines].map(q).join(',')}]) as v where not exists (select 1 from lines l where l.name = v);`);
sql.push('');
sql.push('-- 2) المناطق (اختياري: من منطقة المندوب)');
sql.push(`insert into areas (name) select distinct a.area from _acc a where a.area is not null and not exists (select 1 from areas ar where ar.name = a.area);`);
sql.push('');
sql.push('-- 3) الحسابات');
sql.push(`insert into accounts (name, type, class, area_id, external_code, specialities, notes)
select a.name, a.type::account_type, a.cls::account_class,
       (select id from areas where name = a.area limit 1),
       a.code, a.specialities, a.category
from _acc a
on conflict (external_code) do update set
  name = excluded.name, type = excluded.type, class = excluded.class,
  area_id = coalesce(excluded.area_id, accounts.area_id), specialities = excluded.specialities;`);
sql.push('');
sql.push('-- 4) خطوط كل حساب + التكرار المستحق');
sql.push(`insert into account_lines (account_id, line_id, freq_per_cycle)
select ac.id, l.id, a.freq
from _acc a
join accounts ac on ac.external_code = a.code
join lines l on l.name = any(a.lines)
on conflict (account_id, line_id) do update set freq_per_cycle = excluded.freq_per_cycle;`);
sql.push('');
sql.push('-- 5) إسناد الحسابات للمناديب (صفوف المناديب فقط)');
sql.push(`insert into account_owners (account_id, profile_id)
select ac.id, p.id
from _own o
join accounts ac on ac.external_code = o.code
join profiles p on p.full_name = o.rep
on conflict do nothing;`);
sql.push('commit;');
fs.writeFileSync(outFile, sql.join('\n'), 'utf8');

const repNames = new Set(ownerList.map(o => o.rep));
console.log(`حسابات: ${accList.length} · إسنادات: ${ownerList.length} · مناديب في الإسناد: ${repNames.size} · خطوط: ${lines.size}`);
console.log(`صفوف مناديب: ${repRows} · صفوف مديرين (اتجاهلت للإسناد): ${managerRows}`);
const noOwner = accList.filter(a => !owners.has(a.code));
console.log(`حسابات بدون مندوب: ${noOwner.length}`);
if (rosterPath) {
  const roster = parseCsv(fs.readFileSync(rosterPath, 'utf8'));
  const rosterNames = new Set(roster.map(r => r.employee));
  const missing = [...repNames].filter(n => !rosterNames.has(n));
  console.log(`مناديب في الإسناد مش في الـroster: ${missing.length}${missing.length ? ' — ' + missing.join(', ') : ''}`);
}
fs.writeFileSync(outFile.replace(/\.sql$/, '.json'), JSON.stringify({ accounts: accList, owners: ownerList }, null, 0), 'utf8');
console.log('الملف:', outFile, 'و', outFile.replace(/\.sql$/, '.json'));
