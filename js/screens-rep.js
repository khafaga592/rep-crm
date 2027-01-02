/* ============================================================
   ريب كوتش — شاشات المندوب
   ============================================================ */
(function (global) {
  'use strict';
  var U = RC.util, M = RC.M, S = RC.Store;
  var pages = {};
  var ACTIVE_KEY = 'repcrm.activevisit';

  function activeVisit() { try { return JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null'); } catch (e) { return null; } }
  function setActive(v) { localStorage.setItem(ACTIVE_KEY, JSON.stringify(v)); }
  function clearActive() { localStorage.removeItem(ACTIVE_KEY); }

  /* ---------------- تسجيل الدخول ---------------- */
  pages.login = function () {
    var db = S.db;
    var groups = [
      { role: 'admin', label: 'إدارة' },
      { role: 'manager', label: 'مديرو القطاعات' },
      { role: 'supervisor', label: 'مديرو المناطق' },
      { role: 'rep', label: 'مندوبون' }
    ];
    var quick = db.users.filter(function (u) { return u.role !== 'rep'; }).slice(0, 4);
    var html = '<div class="login-wrap"><div class="login">' +
      '<div class="logo"><div class="mk">RC</div><div><b>ريب كوتش</b><span>نظام متابعة الزيارات الميدانية — نسخة تجريبية</span></div></div>' +
      '<div class="card">' +
      '<h2 style="margin-bottom:4px">تسجيل الدخول</h2>' +
      '<p class="small muted" style="margin-bottom:12px">اختار حساب من القائمة، أو اكتب اسمك، وكلمة السر <b>1234</b> لكل الحسابات التجريبية.</p>' +
      '<div class="search" style="margin-bottom:10px"><input class="input" id="login-search" placeholder="ابحث بالاسم…" autocomplete="off"></div>' +
      '<div id="login-list" style="max-height:300px;overflow:auto">' +
      groups.map(function (g) {
        var us = db.users.filter(function (u) { return u.role === g.role; });
        if (!us.length) return '';
        return '<div class="xs muted" style="margin:10px 0 6px;font-weight:700">' + g.label + ' (' + us.length + ')</div>' +
          us.map(function (u) {
            var mgr = u.managerId ? M.user(u.managerId) : null;
            return '<div class="acct" data-action="pick-login" data-id="' + u.id + '">' +
              '<div class="avatar" style="background:#e6f4f2;color:#0b5c56">' + UI.esc(UI.initials(u.name)) + '</div>' +
              '<div style="flex:1"><div class="nm">' + UI.esc(u.name) + '</div>' +
              '<div class="rl">' + RC.ROLES[u.role].label + (mgr ? ' · تابع لـ ' + UI.esc(mgr.name) : '') + (u.areaId && M.area(u.areaId) ? ' · ' + UI.esc(M.area(u.areaId).name) : '') + '</div></div>' +
              '<span class="muted">›</span></div>';
          }).join('');
      }).join('') +
      '</div>' +
      '<div class="hr"></div>' +
      '<div class="field"><label>كلمة السر</label><input class="input" id="login-pass" type="password" value="1234" inputmode="numeric"></div>' +
      '<button class="btn primary wide" data-action="do-login">دخول</button>' +
      '<p class="xs muted" style="margin-top:10px">بيانات تجريبية بالكامل — أسماء وهمية وأرقام تقديرية. البيانات بتتخزن على جهازك فقط.</p>' +
      '</div></div></div>';
    return html;
  };

  /* ---------------- خطة اليوم (مندوب) ---------------- */
  pages.today = function (ctx) {
    var user = ctx.user, today = U.ymd(new Date());
    var plan = M.planOf(user.id, today);
    var visits = M.visitsOf(user.id).filter(function (v) { return v.date === today; });
    var done = plan.filter(function (p) { return p.status === 'done'; }).length;
    var cov = M.coverage(user.id);
    var st = M.salesVsTarget(user.id, S.db.cycle.id);
    var act = M.activityOf(user.id, today);
    var planPct = plan.length ? Math.round(done / plan.length * 100) : 0;

    var rows = plan.map(function (p) {
      var acc = M.account(p.accountId);
      var v = M.visitForPlan(p.id);
      var docs = S.db.physicians.filter(function (x) { return x.accountId === acc.id; });
      return '<div class="item">' +
        '<div class="body"><div class="name">' + UI.esc(acc.name) + '</div>' +
        '<div class="meta">' + UI.typeBadge(acc.type) + UI.classBadge(acc.class) +
        '<span>' + UI.esc(M.area(acc.areaId).name) + '</span>' +
        (docs.length ? '<span>' + docs.length + ' طبيب</span>' : '') + '</div>' +
        '<div class="xs muted" style="margin-top:4px">هدف الزيارة: ' + UI.esc(p.goal) + '</div></div>' +
        '<div class="side">' + (v ? UI.statusPill(v.status) + '<span class="xs muted">' + U.hhmm(v.startAt) + '</span>'
          : (p.status === 'missed' ? UI.statusPill('missed') : '<a class="btn sm primary" href="#/visit/start?plan=' + p.id + '">ابدأ</a>')) + '</div></div>';
    }).join('');

    return '<div class="page-head"><div class="t"><h1>خطة النهاردة</h1><p>' + U.fmtDate(new Date().toISOString()) + ' · ' + plan.length + ' زيارة مخططة</p></div>' +
      '<div class="row" style="gap:6px"><a class="btn sm primary" href="#/plan">بناء الخطة</a><a class="btn sm ghost" href="#/visits">زياراتي</a></div></div>' +
      (function () {
        var sub = M.planSubmission(user.id, today);
        if (!sub || !sub.submittedAt) return '<div class="note warn" style="margin-bottom:12px">خطة النهاردة لسه ما اتبعتتش للمدير — <a href="#/plan"><b>ابنِ الخطة وابعتها</b></a>.</div>';
        return '<div class="note ok" style="margin-bottom:12px">خطة النهاردة اتبعتت الساعة <b>' + U.hhmm(sub.submittedAt) + '</b> · ' + (sub.entryCount || plan.length) + ' زيارة.</div>';
      })() +
      (act ? '<div class="note info" style="margin-bottom:12px">النهاردة مسجل <b>' + UI.esc(act.type) + '</b>' + (act.half === 'half' ? ' (نصف يوم)' : '') + ' — مش متوقع زيارات.</div>' : '') +
      '<div class="card accent">' + UI.ring(planPct, 'إنجاز خطة النهاردة', done + ' من ' + plan.length + ' زيارة') + '</div>' +
      '<div class="grid g3" style="margin-bottom:12px">' +
      UI.stat('زيارات النهاردة', done, 'و' + visits.filter(function (v) { return v.status === 'pending'; }).length + ' معلّقة') +
      UI.stat('تغطية الدورة', cov.pct + '٪', cov.coveredAccounts + ' من ' + cov.dueAccounts + ' حساب') +
      UI.stat('مبيعات / هدف', st.pct + '٪', UI.money(st.sold) + ' من ' + UI.money(st.target)) +
      '</div>' +
      '<div class="card"><div class="card-head"><h3>خطة اليوم</h3><a class="btn sm ghost" href="#/visit/new">＋ زيارة غير مخططة</a></div>' +
      (rows ? '<div class="list">' + rows + '</div>' : '<div class="empty"><span class="big">▤</span>مفيش خطة مسجلة النهاردة.<br><a href="#/plan">ابنِ خطة النهاردة وابعتها للمدير</a></div>') +
      '</div>';
  };

  /* ---------------- بناء خطة اليوم (مندوب) ---------------- */
  pages.plan = function (ctx) {
    var user = ctx.user;
    var today = U.ymd(new Date());
    var date = ctx.query.date || today;
    var sub = M.planSubmission(user.id, date);
    var entries = M.planOf(user.id, date);
    var chosen = {}; entries.forEach(function (e) { chosen[e.accountId] = e.goal; });
    var goalDefault = (sub && sub.note) || (entries[0] && entries[0].goal) || 'زيارة دورية';
    var accs = S.db.accounts.filter(function (a) { return a.active !== false && (a.ownerIds || []).indexOf(user.id) >= 0; });
    var rank = { 'A+': 0, 'A': 1, 'B': 2, 'C': 3 };
    accs.sort(function (a, b) {
      var ra = rank[a.class] === undefined ? 9 : rank[a.class], rb = rank[b.class] === undefined ? 9 : rank[b.class];
      return ra - rb || String(a.name).localeCompare(String(b.name), 'ar');
    });
    var days = [0, 1, 2].map(function (n) { var d = new Date(); d.setDate(d.getDate() + n); return { date: U.ymd(d), label: n === 0 ? 'النهاردة' : n === 1 ? 'بكرة' : 'بعده' }; });
    var dayLabel = date === today ? 'النهاردة' : U.fmtDateShort(date + 'T12:00:00');

    var rows = accs.map(function (a) {
      var on = !!chosen[a.id];
      var last = S.db.visits.filter(function (v) { return v.repId === user.id && v.accountId === a.id; })
        .sort(function (x, y) { return x.startAt < y.startAt ? 1 : -1; })[0];
      return '<div class="item plan-row' + (on ? ' on' : '') + '" data-action="plan-toggle" data-id="' + a.id + '" style="cursor:pointer">' +
        '<div class="body"><div class="name">' + UI.esc(a.name) + '</div>' +
        '<div class="meta">' + UI.typeBadge(a.type) + UI.classBadge(a.class) +
        '<span>' + UI.esc(M.area(a.areaId) ? M.area(a.areaId).name : '—') + '</span>' +
        (last ? '<span>آخر زيارة: ' + U.fmtDateShort(last.date + 'T12:00:00') + '</span>' : '<span class="muted">مفيش زيارة قبل كده</span>') +
        '</div></div>' +
        '<div class="side"><span class="pill ' + (on ? 'ok' : '') + '">' + (on ? '✓ مختار' : '＋') + '</span></div></div>';
    }).join('');

    var statusCard = (sub && sub.submittedAt)
      ? '<div class="note ok" style="margin-bottom:12px">خطة ' + dayLabel + ' اتبعتت الساعة <b>' + U.hhmm(sub.submittedAt) + '</b> · ' + (sub.entryCount || entries.length) + ' زيارة. لو عدّلت فيها، ابعتها تاني عشان المدير يشوف التعديل.</div>'
      : '<div class="note warn" style="margin-bottom:12px">خطة ' + dayLabel + ' لسه ما اتبعتتش. المدير شايف إنها <b>مش مسلّمة</b> لحد ما تدوس إرسال.</div>';

    return '<div class="page-head"><div class="t"><h1>بناء خطة اليوم</h1><p>' + U.fmtDate(date + 'T12:00:00') + ' · ' + accs.length + ' حساب متاح ليك</p></div>' +
      '<a class="btn sm ghost" href="#/today">رجوع</a></div>' +
      '<div class="chips" style="margin-bottom:10px">' + days.map(function (d) {
        return '<a class="chip ' + (d.date === date ? 'on' : '') + '" href="#/plan?date=' + d.date + '">' + d.label + '</a>';
      }).join('') + '</div>' +
      statusCard +
      '<div class="card"><div class="card-head"><h3>اختار حسابات الخطة</h3><span class="sub" id="plan-count">' + entries.length + ' مختار</span></div>' +
      '<div class="search" style="margin-bottom:8px"><input class="input" id="plan-search" placeholder="ابحث باسم الحساب…" autocomplete="off"></div>' +
      (rows ? '<div class="list" id="plan-list">' + rows + '</div>' : '<div class="empty">مفيش حسابات مسندة لك — كلّم مديرك.</div>') +
      '</div>' +
      '<div class="card"><div class="field"><label>هدف اليوم / ملاحظة للمدير</label>' +
      '<input class="input" id="plan-goal" value="' + UI.esc(goalDefault) + '" placeholder="مثال: تغطية عيادات مدينة نصر"></div>' +
      '<div class="row" style="gap:8px;margin-top:8px">' +
      '<button class="btn ghost" data-action="plan-save" style="flex:1">حفظ كمسودة</button>' +
      '<button class="btn primary" data-action="plan-submit" style="flex:1">إرسال الخطة للمدير</button></div>' +
      '<p class="xs muted" style="margin-top:8px">الحد اليومي المتفق عليه ' + (S.db.settings.minDailyVisits || 6) + ' زيارات. الإرسال بيسجّل وقت التسليم وعدد الزيارات للمدير.</p></div>';
  };

  /* ---------------- بدء زيارة ---------------- */
  pages.visitStart = function (ctx) {
    var user = ctx.user;
    var act = activeVisit();
    if (act && act.repId === user.id) return runningVisit(user, act);

    var planId = ctx.query.plan;
    var planEntry = planId ? S.db.plan.filter(function (p) { return p.id === planId; })[0] : null;
    var accId = planEntry ? planEntry.accountId : ctx.query.acc;
    var acc = accId ? M.account(accId) : null;

    if (!acc) {
      var today = U.ymd(new Date());
      var mine = M.accountsOf(user.id);
      var planned = M.planOf(user.id, today).map(function (p) { return p.accountId; });
      mine.sort(function (a, b) {
        var pa = planned.indexOf(a.id) >= 0 ? 0 : 1, pb = planned.indexOf(b.id) >= 0 ? 0 : 1;
        return pa - pb || a.name.localeCompare(b.name, 'ar');
      });
      return '<div class="page-head"><div class="t"><h1>تسجيل زيارة</h1><p>اختار الحساب اللي هتزوره</p></div></div>' +
        '<div class="card"><div class="search"><input class="input" id="acc-search" placeholder="ابحث باسم الصيدلية أو المستشفى…" autocomplete="off"></div></div>' +
        '<div class="card" id="acc-pick-list">' + accRows(mine.slice(0, 40), user) + '</div>';
    }

    var docs = S.db.physicians.filter(function (x) { return x.accountId === acc.id; });
    var lastV = S.db.visits.filter(function (v) { return v.repId === user.id && v.accountId === acc.id; }).sort(function (a, b) { return a.startAt < b.startAt ? 1 : -1; })[0];
    return '<div class="page-head"><div class="t"><h1>ابدأ زيارة</h1><p>' + UI.esc(acc.name) + '</p></div><a class="btn sm" href="#/visit/new">تغيير الحساب</a></div>' +
      '<div class="card">' +
      '<div class="row wrap" style="margin-bottom:8px">' + UI.typeBadge(acc.type) + UI.classBadge(acc.class) +
      '<span class="pill">' + UI.esc(M.area(acc.areaId).name) + '</span>' +
      (acc.specialities.length ? '<span class="pill info">' + UI.esc(acc.specialities.join(' · ')) + '</span>' : '') + '</div>' +
      '<div class="kv"><div class="k">العنوان</div><div class="v">' + UI.esc(acc.address) + '</div>' +
      '<div class="k">آخر زيارة</div><div class="v">' + (lastV ? U.fmtDate(lastV.startAt) + ' — ' + U.hhmm(lastV.startAt) : 'أول زيارة') + '</div>' +
      (planEntry ? '<div class="k">هدف الزيارة</div><div class="v">' + UI.esc(planEntry.goal) + '</div>' : '') +
      '</div></div>' +
      (docs.length ? '<div class="card"><div class="card-head"><h3>الطبيب</h3><span class="sub">اختياري</span></div>' +
        '<div class="chips" id="doc-pick">' + docs.map(function (d) {
          return '<button class="chip" data-action="pick-doc" data-id="' + d.id + '">' + UI.esc(d.name) + ' · ' + UI.esc(d.specialty) + '</button>';
        }).join('') + '<button class="chip on" data-action="pick-doc" data-id="">بدون طبيب</button></div></div>' : '') +
      '<div class="card"><div class="row" style="gap:8px;align-items:flex-start"><div style="flex:1"><b>الموقع هيتسجل مع بداية الزيارة</b>' +
      '<p class="xs muted" style="margin-top:4px">التطبيق بياخد قراءة GPS واحدة عند البدء وواحدة عند الإنهاء — مفيش تتبع مستمر، حفاظًا على البطارية.</p></div></div>' +
      '<button class="btn primary wide" style="margin-top:12px" data-action="start-visit" data-acc="' + acc.id + '" data-plan="' + (planEntry ? planEntry.id : '') + '">ابدأ الزيارة الآن</button>' +
      '</div>';
  };

  function accRows(list, user) {
    if (!list.length) return '<div class="empty">لا توجد حسابات</div>';
    return '<div class="list">' + list.map(function (a) {
      var last = S.db.visits.filter(function (v) { return v.repId === user.id && v.accountId === a.id; }).sort(function (x, y) { return x.startAt < y.startAt ? 1 : -1; })[0];
      return '<div class="item"><div class="body"><div class="name">' + UI.esc(a.name) + '</div>' +
        '<div class="meta">' + UI.typeBadge(a.type) + UI.classBadge(a.class) + '<span>' + UI.esc(M.area(a.areaId).name) + '</span>' +
        (last ? '<span>آخر زيارة ' + U.fmtDateShort(last.startAt) + '</span>' : '<span>لم تُزر</span>') + '</div></div>' +
        '<div class="side"><a class="btn sm primary" href="#/visit/start?acc=' + a.id + '">زيارة</a></div></div>';
    }).join('') + '</div>';
  }

  function runningVisit(user, act) {
    var acc = M.account(act.accountId);
    var elapsedSec = Math.max(0, Math.floor((Date.now() - new Date(act.startAt).getTime()) / 1000));
    var elapsed = Math.floor(elapsedSec / 60);
    return '<div class="page-head"><div class="t"><h1>زيارة جارية</h1><p>' + UI.esc(acc.name) + '</p></div></div>' +
      '<div class="card accent" style="text-align:center">' +
      '<div class="pill ok" style="margin-bottom:8px"><span class="dot ok pulse"></span> الزيارة بدأت</div>' +
      '<div class="timer" id="visit-timer" data-start="' + act.startAt + '">' + String(elapsed).padStart(2, '0') + ':' + String(elapsedSec % 60).padStart(2, '0') + '</div>' +
      '<div class="small muted">بدأت ' + U.hhmm(act.startAt) + '</div>' +
      '<div class="hr"></div>' +
      '<div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap">' +
      (act.geoOk ? '<span class="pill ok">GPS · دقة ' + act.accuracy + ' م</span>' : '<span class="pill warn">موقع تقريبي (بدون GPS)</span>') +
      '<span class="pill ' + (act.inRange ? 'ok' : 'bad') + '">' + (act.inRange ? 'داخل النطاق' : 'خارج النطاق') + ' · ' + act.distance + ' م</span>' +
      '</div></div>' +
      '<div class="card"><button class="btn primary wide" data-action="end-visit">إنهاء الزيارة وتسجيل التفاصيل</button>' +
      '<button class="btn ghost wide" style="margin-top:8px" data-action="cancel-visit">إلغاء الزيارة</button></div>';
  }

  /* ---------------- إنهاء زيارة ---------------- */
  pages.visitEnd = function (ctx) {
    var user = ctx.user, act = activeVisit();
    if (!act) return '<div class="card empty">لا توجد زيارة جارية. <a href="#/visit/new">ابدأ زيارة</a></div>';
    var acc = M.account(act.accountId);
    var dur = U.minutesBetween(act.startAt, new Date().toISOString());
    var mine = S.db.products.filter(function (p) { return user.lineIds.indexOf(p.lineId) >= 0; });
    /* لو المستخدم مش مربوط بخط، نعرض كل المنتجات بدل قائمة فاضية */
    var prods = mine.length ? mine : S.db.products;
    return '<div class="page-head"><div class="t"><h1>إنهاء الزيارة</h1><p>' + UI.esc(acc.name) + ' · ' + dur + ' دقيقة</p></div></div>' +
      '<div class="card tight"><div class="row wrap small"><span class="pill ok">بدأت ' + U.hhmm(act.startAt) + '</span>' +
      '<span class="pill">المدة ' + dur + ' د</span>' +
      '<span class="pill ' + (act.inRange ? 'ok' : 'bad') + '">' + (act.inRange ? 'داخل النطاق' : 'خارج النطاق') + '</span>' +
      (act.geoOk ? '<span class="pill">دقة ' + act.accuracy + ' م</span>' : '<span class="pill warn">موقع تقريبي</span>') + '</div></div>' +
      '<div class="card"><h3 style="margin-bottom:8px">المنتجات اللي عُرضت</h3>' +
      '<div class="chips" id="prod-pick">' + prods.map(function (p) {
        return '<button class="chip" data-action="toggle-prod" data-id="' + p.id + '">' + UI.esc(p.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="field" style="margin-top:12px"><label>عينات مسلّمة (اختياري)</label><div id="sample-box" class="small muted">اختار منتج أولًا</div></div>' +
      '<div class="field"><label>ملاحظة الطبيب / الصيدلي</label><textarea class="input" id="visit-notes" placeholder="مثال: مهتم بالعبوة الجديدة، طلب دراسة…"></textarea></div>' +
      '<div class="field"><label>هدف الزيارة القادمة</label><input class="input" id="visit-goal" list="goal-list" placeholder="مثال: تثبيت طلبية الشهر القادم">' +
      '<datalist id="goal-list">' + S.db.goalPool.map(function (g) { return '<option value="' + UI.esc(g) + '">'; }).join('') + '</datalist></div>' +
      '<button class="btn primary wide" data-action="save-visit">حفظ الزيارة (تذهب لموافقة المدير)</button>' +
      '</div>';
  };

  /* ---------------- زياراتي ---------------- */
  pages.visits = function (ctx) {
    var user = ctx.user;
    var scope = user.role === 'rep' ? [user.id] : M.subtree(user.id);
    var all = M.visitsIn(scope, '2000-01-01', '2100-01-01').sort(function (a, b) { return a.startAt < b.startAt ? 1 : -1; });
    var f = ctx.query.status || 'all';
    var list = all.filter(function (v) { return f === 'all' || v.status === f; }).slice(0, 60);
    var rows = list.map(function (v) {
      var acc = M.account(v.accountId), rep = M.user(v.repId);
      return '<tr class="click" data-action="visit-sheet" data-id="' + v.id + '">' +
        '<td class="mono small">' + U.fmtDateShort(v.startAt) + '<br><span class="muted">' + U.hhmm(v.startAt) + '</span></td>' +
        '<td><b class="small">' + UI.esc(acc.name) + '</b><br><span class="xs muted">' + UI.esc(rep.name) + ' · ' + U.minutesBetween(v.startAt, v.endAt) + ' د</span></td>' +
        '<td>' + UI.statusPill(v.status) + (v.queued ? ' <span class="pill warn">في الانتظار</span>' : '') + '</td></tr>';
    }).join('');
    return '<div class="page-head"><div class="t"><h1>الزيارات</h1><p>' + all.length + ' زيارة مسجلة</p></div>' +
      '<button class="btn sm" data-action="export-visits">تصدير Excel</button></div>' +
      '<div class="chips" style="margin-bottom:10px">' +
      [['all', 'الكل'], ['pending', 'معلّقة'], ['approved', 'معتمدة'], ['rejected', 'مرفوضة']].map(function (s) {
        return '<a class="chip ' + (f === s[0] ? 'on' : '') + '" href="#/visits?status=' + s[0] + '">' + s[1] + '</a>';
      }).join('') + '</div>' +
      '<div class="card tight"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>الحساب</th><th>الحالة</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="3"><div class="empty">لا توجد زيارات</div></td></tr>') + '</tbody></table></div></div>';
  };

  /* ---------------- حساباتي ---------------- */
  pages.accounts = function (ctx) {
    var user = ctx.user;
    var isRep = user.role === 'rep';
    var scope = isRep ? [user.id] : M.repsUnder(user.id).map(function (r) { return r.id; });
    var list = S.db.accounts.filter(function (a) {
      return a.ownerIds.some(function (o) { return scope.indexOf(o) >= 0; });
    });
    var q = (ctx.query.q || '').toLowerCase();
    var type = ctx.query.type || 'all';
    var cls = ctx.query.cls || 'all';
    var rows = list.filter(function (a) {
      if (type !== 'all' && a.type !== type) return false;
      if (cls !== 'all' && a.class !== cls) return false;
      if (q && (a.name + ' ' + a.address).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var cov = {};
    S.db.visits.forEach(function (v) { if (v.date >= S.db.cycle.start) cov[v.accountId] = (cov[v.accountId] || 0) + 1; });

    return '<div class="page-head"><div class="t"><h1>' + (isRep ? 'حساباتي' : 'شبكة الحسابات') + '</h1><p>' + rows.length + ' حساب من ' + list.length + '</p></div>' +
      '<button class="btn sm" data-action="export-accounts">تصدير Excel</button></div>' +
      '<div class="card tight"><div class="search" style="margin-bottom:8px"><input class="input" id="acc-search" placeholder="ابحث بالاسم أو العنوان…" value="' + UI.esc(ctx.query.q || '') + '" autocomplete="off"></div>' +
      '<div class="chips">' +
      [['all', 'كل الأنواع'], ['PM', 'PM صيدلية سوق'], ['PH', 'PH صيدلية مستشفى'], ['AM', 'AM مستشفى/مركز']].map(function (t) {
        return '<a class="chip ' + (type === t[0] ? 'on' : '') + '" href="#/accounts?type=' + t[0] + '&cls=' + cls + '">' + t[1] + '</a>';
      }).join('') +
      RC.CLASSES.map(function (c) {
        return '<a class="chip ' + (cls === c ? 'on' : '') + '" href="#/accounts?type=' + type + '&cls=' + c + '">' + c + '</a>';
      }).join('') + '</div></div>' +
      '<div class="card tight"><div class="list">' + rows.slice(0, 80).map(function (a) {
        var owner = M.user(a.ownerIds[0]);
        var n = cov[a.id] || 0;
        var need = a.freq[a.lineIds[0]] || 1;
        return '<div class="item" data-action="account-sheet" data-id="' + a.id + '" style="cursor:pointer">' +
          '<div class="body"><div class="name">' + UI.esc(a.name) + '</div>' +
          '<div class="meta">' + UI.typeBadge(a.type) + UI.classBadge(a.class) + '<span>' + UI.esc(M.area(a.areaId).name) + '</span>' +
          (isRep ? '' : '<span>' + UI.esc(owner ? owner.name : '') + '</span>') + '</div></div>' +
          '<div class="side"><span class="pill ' + (n >= need ? 'ok' : (n ? 'warn' : 'bad')) + '">' + n + '/' + need + ' في الدورة</span></div></div>';
      }).join('') + (rows.length ? '' : '<div class="empty">لا نتائج</div>') + '</div></div>';
  };

  /* ---------------- حسابي ---------------- */
  pages.me = function (ctx) {
    var u = ctx.user;
    var cov = M.coverage(u.id), adh = M.adherence(u.id), st = M.salesVsTarget(u.id, S.db.cycle.id);
    var mgr = M.managerOf(u);
    return '<div class="page-head"><div class="t"><h1>' + UI.esc(u.name) + '</h1><p>' + RC.ROLES[u.role].label + (u.areaId && M.area(u.areaId) ? ' · ' + UI.esc(M.area(u.areaId).name) : '') + '</p></div>' +
      '<button class="btn sm" data-action="logout">خروج</button></div>' +
      '<div class="grid g3" style="margin-bottom:12px">' +
      UI.stat('تغطية الدورة', cov.pct + '٪', cov.coveredAccounts + '/' + cov.dueAccounts) +
      UI.stat('التزام بالخطة', adh.pct + '٪', adh.done + '/' + adh.total) +
      UI.stat('مبيعات/هدف', st.pct + '٪', UI.money(st.sold)) +
      '</div>' +
      '<div class="card"><h3 style="margin-bottom:8px">بياناتي</h3><div class="kv">' +
      '<div class="k">المدير المباشر</div><div class="v">' + (mgr ? UI.esc(mgr.name) : '—') + '</div>' +
      '<div class="k">الهاتف</div><div class="v mono">' + UI.esc(u.phone) + '</div>' +
      '<div class="k">الخطوط</div><div class="v">' + u.lineIds.map(function (l) { return UI.esc(M.line(l).name); }).join(' · ') + '</div>' +
      '<div class="k">تاريخ التعيين</div><div class="v">' + UI.esc(u.joinedAt) + '</div>' +
      '</div></div>' +
      '<div class="card"><h3 style="margin-bottom:8px">آخر ١٤ يوم</h3>' + UI.columnsChart(M.visitsPerDay(u.id, 14), { target: 6 }) + '</div>' +
      '<div class="card" id="install-card"><h3 style="margin-bottom:6px">ثبّت التطبيق على الموبايل</h3>' +
      '<p class="small muted" style="margin-bottom:8px">يفتح من الشاشة الرئيسية زي أي تطبيق، ويشتغل بدون إنترنت.</p>' +
      '<button class="btn primary wide" data-action="install-app">تثبيت التطبيق</button>' +
      '<p class="xs muted" style="margin-top:8px">على آيفون: من سفاري اضغط زر المشاركة ← «إضافة إلى الشاشة الرئيسية».</p></div>' +
      '<div class="card"><button class="btn wide" data-action="reset-demo">إعادة تعيين البيانات التجريبية</button>' +
      '<p class="xs muted" style="margin-top:8px">ده بيمسح أي زيارات سجلتها ويرجّع البيانات التجريبية الأصلية.</p></div>';
  };

  global.RC.pages = Object.assign(global.RC.pages || {}, pages);
  global.RC.visitDraft = { activeVisit: activeVisit, setActive: setActive, clearActive: clearActive };
})(window);
