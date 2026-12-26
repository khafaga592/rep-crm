#!/usr/bin/env node
/**
 * فحص ما بعد التركيب: بيتأكد إن الدخول شغال، وإن RLS فعلاً بيمنع كل مندوب
 * من رؤية بيانات غيره، وإن المدير بيشوف شجرته فقط.
 *
 * التشغيل (بعد تشغيل SQL وإنشاء المستخدمين وضبط config.js):
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_ANON_KEY=eyJ... \
 *   REP_EMAIL=rep01@avento.example REP_PASS=... \
 *   REP2_EMAIL=rep02@avento.example REP2_PASS=... \
 *   MGR_EMAIL=sup01@avento.example MGR_PASS=... \
 *   node scripts/verify-cloud.mjs
 *
 * المخرجات: جدول PASS/FAIL. أي FAIL يعني إن فيه مشكلة أمان أو إعداد،
 * ومينفعش النظام يتسلّم للمناديب قبل ما كل الصفوف تبقى PASS.
 */

const URL_ = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;
const creds = {
  rep: [process.env.REP_EMAIL, process.env.REP_PASS],
  rep2: [process.env.REP2_EMAIL, process.env.REP2_PASS],
  mgr: [process.env.MGR_EMAIL, process.env.MGR_PASS]
};
if (!URL_ || !ANON) { console.error('محتاج SUPABASE_URL و SUPABASE_ANON_KEY'); process.exit(1); }

const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} — ${name}${detail ? ' · ' + detail : ''}`); };

async function signIn(email, password) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || j.msg || r.status);
  return { token: j.access_token, uid: j.user.id };
}

async function rest(token, path, opt = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...opt,
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opt.headers || {}) }
  });
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch { data = text; }
  return { ok: r.ok, status: r.status, data };
}

(async () => {
  // 1) تسجيل الدخول
  let rep, rep2, mgr;
  try { rep = await signIn(...creds.rep); check('دخول المندوب', true, creds.rep[0]); }
  catch (e) { check('دخول المندوب', false, e.message); }
  try { rep2 = await signIn(...creds.rep2); check('دخول مندوب ثانٍ', true); } catch (e) { check('دخول مندوب ثانٍ', false, e.message); }
  try { mgr = await signIn(...creds.mgr); check('دخول المدير', true, creds.mgr[0]); } catch (e) { check('دخول المدير', false, e.message); }
  if (!rep || !mgr) return finish();

  // 2) المندوب يشوف زياراته فقط
  const mine = await rest(rep.token, `visits?select=id,rep_id&limit=500`);
  if (mine.ok) {
    const foreign = (mine.data || []).filter(v => v.rep_id !== rep.uid);
    check('المندوب لا يرى زيارات غيره', foreign.length === 0, `${(mine.data || []).length} زيارة، ${foreign.length} غريبة`);
  } else check('قراءة الزيارات (مندوب)', false, `${mine.status} ${JSON.stringify(mine.data).slice(0, 120)}`);

  // 3) المندوب لا يستطيع إنشاء زيارة باسم غيره
  if (rep2) {
    const forged = await rest(rep.token, 'visits', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ rep_id: rep2.uid, account_id: '00000000-0000-0000-0000-000000000000', visited_on: new Date().toISOString().slice(0, 10), started_at: new Date().toISOString() })
    });
    check('منع إنشاء زيارة باسم مندوب آخر', !forged.ok, forged.ok ? 'تم الإنشاء — ثغرة!' : `مرفوض ${forged.status}`);
  }

  // 4) المندوب لا يستطيع اعتماد زيارته
  const own = (mine.data || [])[0];
  if (own) {
    const approve = await rest(rep.token, `visits?id=eq.${own.id}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status: 'approved' })
    });
    const changed = approve.ok && Array.isArray(approve.data) && approve.data.some(v => v.status === 'approved');
    check('المندوب لا يعتمد زيارته بنفسه', !changed, changed ? 'تم الاعتماد — ثغرة!' : `مرفوض/غير مسموح ${approve.status}`);
  } else check('اختبار الاعتماد الذاتي', true, 'لا توجد زيارات للمندوب بعد — يتخطى');

  // 5) المدير يشوف شجرته فقط
  const mgrVisits = await rest(mgr.token, 'visits?select=rep_id&limit=1000');
  const mgrProfiles = await rest(mgr.token, 'profiles?select=id,manager_id&limit=200');
  check('المدير يقرأ الزيارات', mgrVisits.ok, `${(mgrVisits.data || []).length} زيارة`);
  if (mgrProfiles.ok) {
    const ids = new Set((mgrProfiles.data || []).map(p => p.id));
    const stray = (mgrVisits.data || []).filter(v => !ids.has(v.rep_id));
    check('المدير لا يرى زيارات خارج شجرته', stray.length === 0, `${stray.length} زيارة خارج الشجرة`);
    check('شجرة المدير فيها أكثر من مستخدم', (mgrProfiles.data || []).length > 1, `${(mgrProfiles.data || []).length} مستخدمًا`);
  }

  // 6) البيانات الأساسية موجودة
  for (const t of ['areas', 'lines', 'products', 'cycles', 'settings']) {
    const r = await rest(rep.token, `${t}?select=*&limit=5`);
    check(`قراءة ${t}`, r.ok && (r.data || []).length > 0, `${(r.data || []).length} صف`);
  }
  const accs = await rest(rep.token, 'accounts?select=id&limit=5');
  check('المندوب يقرأ حساباته', accs.ok, `${(accs.data || []).length} حساب`);

  finish();
})();

function finish() {
  const failed = results.filter(r => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} ناجح`);
  if (failed.length) { console.log('فيه فشل — راجع 002_rls.sql قبل التسليم.'); process.exitCode = 1; }
}
