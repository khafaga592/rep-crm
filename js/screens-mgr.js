/* ============================================================
   ريب كوتش — شاشات المدير (الخمس شاشات + التقارير)
   ============================================================ */
(function (global) {
  'use strict';
  var U = RC.util, M = RC.M, S = RC.Store;
  var pages = global.RC.pages || {};

  function scopeOf(user) { return user.role === 'rep' ? [user.id] : M.subtree(user.id); }
  function repsOf(user) { return M.repsUnder(user.id); }
  function dayOptions(user) {
    var today = U.ymd(new Date()), demo = S.db.demoThrough;
    return [['today', today, 'النهاردة'], ['demo', demo, 'آخر يوم بيانات (' + U.fmtDateShort(demo + 'T12:00:00') + ')']];
  }

  /* ---------------- ١) خطة اليوم لكل مندوب ---------------- */
  pages.team = function (ctx) {
    var user = ctx.user;
    var reps = repsOf(user);
    var date = ctx.query.date || S.db.demoThrough;
    var summary = M.teamSummary(reps.map(function (r) { return r.id; }), date);
    var totalPlan = summary.reduce(function (s, x) { return s + x.plan; }, 0);
    var totalDone = summary.reduce(function (s, x) { return s + x.done; }, 0);
    var pendingAll = M.pending(reps.map(function (r) { return r.id; })).length;
    var exc = M.exceptions(reps.map(function (r) { return r.id; }), date);
    var todayY = U.ymd(new Date());
    var subCount = reps.filter(function (r) { var sb = M.planSubmission(r.id, todayY); return !!(sb && sb.submittedAt); }).length;

    var rows = summary.sort(function (a, b) { return (b.done / (b.plan || 1)) - (a.done / (a.plan || 1)); }).map(function (x) {
      var pct = x.plan ? Math.round(x.done / x.plan * 100) : 0;
      return '<div class="item" data-action="open-rep" data-id="' + x.rep.id + '" style="cursor:pointer">' +
        '<div class="body"><div class="name">' + UI.esc(x.rep.name) + ' <span class="xs muted">' + (x.activity ? '· ' + UI.esc(x.activity.type) : '') + '</span></div>' +
        '<div class="meta"><span class="dot ' + (x.online.state === 'online' ? 'ok' : x.online.state === 'recent' ? 'warn' : 'bad') + '"></span>' +
        '<span>' + UI.esc(x.online.label) + '</span><span>' + UI.esc(M.area(x.rep.areaId).name) + '</span></div>' +
        '<div style="margin-top:6px">' + UI.progress(x.done, x.plan || 1, pct >= 80 ? 'ok' : pct >= 50 ? '' : 'warn') + '</div></div>' +
        '<div class="side"><b class="mono">' + x.done + '/' + x.plan + '</b><span class="xs muted">' + pct + '٪</span>' +
        (x.pending ? '<span class="pill warn">' + x.pending + ' معلّقة</span>' : '') + '</div></div>';
    }).join('');

    return '<div class="page-head"><div class="t"><h1>خطة الفريق</h1><p>' + U.fmtDate(date + 'T12:00:00') + ' · ' + reps.length + ' مندوب</p></div>' +
      '<button class="btn sm" data-action="export-team">تصدير Excel</button></div>' +
      '<div class="chips" style="margin-bottom:10px">' + dayOptions(user).map(function (o) {
        return '<a class="chip ' + (date === o[1] ? 'on' : '') + '" href="#/team?date=' + o[1] + '">' + o[2] + '</a>';
      }).join('') + '</div>' +
      '<div class="grid g4" style="margin-bottom:12px">' +
      UI.stat('زيارات اليوم', totalDone, 'من ' + totalPlan + ' مخططة') +
      UI.stat('نسبة الإنجاز', (totalPlan ? Math.round(totalDone / totalPlan * 100) : 0) + '٪', 'على مستوى الفريق') +
      UI.stat('موافقات معلّقة', pendingAll, 'محتاجة قرارك') +
      UI.stat('استثناءات', exc.length, 'في ' + U.fmtDateShort(date + 'T12:00:00')) +
      '</div>' +
      '<a class="card accent" href="#/plans" style="display:block;margin-bottom:12px;text-decoration:none"><div class="row"><div style="flex:1"><b>خطط اليوم</b><p class="xs muted" style="margin-top:2px">' + subCount + ' من ' + reps.length + ' مندوب سلّم خطته النهاردة — شوف مين سلّم ومين لأ</p></div><span class="muted">›</span></div></a>' +
      '<div class="card"><div class="card-head"><h3>حالة كل مندوب</h3><span class="sub">اضغط على الاسم لكارت المندوب</span></div>' +
      (rows || '<div class="empty">لا يوجد مندوبون تحت صلاحيتك</div>') + '</div>';
  };

  /* ---------------- ١ب) خطط اليوم: مين سلّم ومين لأ ---------------- */
  pages.plans = function (ctx) {
    var user = ctx.user, reps = repsOf(user);
    var today = U.ymd(new Date());
    var date = ctx.query.date || today;
    var rows = reps.map(function (r) {
      var sub = M.planSubmission(r.id, date);
      var plan = M.planOf(r.id, date);
      var done = M.visitsOf(r.id).filter(function (v) { return v.date === date && v.status !== 'rejected'; }).length;
      return {
        rep: r, sub: sub, submittedAt: (sub && sub.submittedAt) || null,
        count: (sub && sub.entryCount) || plan.length, done: done, note: sub && sub.note
      };
    });
    var subs = rows.filter(function (x) { return !!x.submittedAt; })
      .sort(function (a, b) { return a.submittedAt < b.submittedAt ? -1 : 1; });
    var miss = rows.filter(function (x) { return !x.submittedAt; })
      .sort(function (a, b) { return String(a.rep.name).localeCompare(String(b.rep.name), 'ar'); });
    var totalPlanned = subs.reduce(function (s, x) { return s + x.count; }, 0);
    var totalDone = subs.reduce(function (s, x) { return s + x.done; }, 0);
    var pct = reps.length ? Math.round(subs.length / reps.length * 100) : 0;

    var subRows = subs.map(function (x) {
      return '<div class="item" data-action="open-rep" data-id="' + x.rep.id + '" style="cursor:pointer">' +
        '<div class="body"><div class="name">' + UI.esc(x.rep.name) + '</div>' +
        '<div class="meta"><span>' + UI.esc(M.area(x.rep.areaId) ? M.area(x.rep.areaId).name : '—') + '</span>' +
        '<span>سلّم الساعة <b>' + U.hhmm(x.submittedAt) + '</b></span>' +
        (x.note ? '<span>' + UI.esc(x.note) + '</span>' : '') + '</div></div>' +
        '<div class="side"><b class="mono">' + x.count + '</b><span class="xs muted">زيارة مخططة</span>' +
        (x.done ? '<span class="pill ok">' + x.done + ' تمت</span>' : '') + '</div></div>';
    }).join('');

    var missRows = miss.map(function (x) {
      return '<div class="item" data-action="open-rep" data-id="' + x.rep.id + '" style="cursor:pointer">' +
        '<div class="body"><div class="name">' + UI.esc(x.rep.name) + '</div>' +
        '<div class="meta"><span>' + UI.esc(M.area(x.rep.areaId) ? M.area(x.rep.areaId).name : '—') + '</span>' +
        '<span class="muted">' + (x.sub ? 'فيه مسودة من غير إرسال' : 'مفيش خطة ولا مسودة') + '</span></div></div>' +
        '<div class="side"><span class="pill bad">لم يرسل</span></div></div>';
    }).join('');

    var days = [0, 1].map(function (n) { var d = new Date(); d.setDate(d.getDate() + n); return { date: U.ymd(d), label: n === 0 ? 'النهاردة' : 'بكرة' }; });

    return '<div class="page-head"><div class="t"><h1>خطط اليوم</h1><p>' + U.fmtDate(date + 'T12:00:00') + ' · ' + reps.length + ' مندوب تحت صلاحيتك</p></div>' +
      '<a class="btn sm ghost" href="#/team">خطة الفريق</a></div>' +
      '<div class="chips" style="margin-bottom:10px">' + days.map(function (d) {
        return '<a class="chip ' + (d.date === date ? 'on' : '') + '" href="#/plans?date=' + d.date + '">' + d.label + '</a>';
      }).join('') + '</div>' +
      '<div class="grid g3" style="margin-bottom:12px">' +
      UI.stat('سلّموا الخطة', subs.length + '/' + reps.length, pct + '٪ من الفريق') +
      UI.stat('زيارات مخططة', totalPlanned, 'من اللي سلّموا') +
      UI.stat('لم يرسل', miss.length, 'محتاجين متابعة', miss.length ? 'warn' : '') +
      '</div>' +
      '<div class="card"><div class="card-head"><h3>سلّموا (' + subs.length + ')</h3><span class="sub">بالترتيب حسب وقت الإرسال</span></div>' +
      (subRows || '<div class="empty">محدش سلّم خطة ' + (date === today ? 'النهاردة' : 'لليوم ده') + ' لسه</div>') + '</div>' +
      '<div class="card"><div class="card-head"><h3>لم يرسل (' + miss.length + ')</h3><span class="sub">' + (totalDone ? totalDone + ' زيارة تمت من اللي سلّموا' : '') + '</span></div>' +
      (missRows || '<div class="empty">كل الفريق سلّم — تمام</div>') + '</div>';
  };

  /* ---------------- ٢) أين الجميع الآن ---------------- */
  pages.map = function (ctx) {
    var user = ctx.user, reps = repsOf(user);
    var points = reps.map(function (r) {
      var lv = M.lastVisit(r.id);
      var acc = lv ? M.account(lv.accountId) : null;
      var area = M.area(r.areaId);
      var st = M.online(r.id);
      var col = st.state === 'online' ? '#15803d' : (st.state === 'recent' ? '#f59e0b' : '#b91c1c');
      var lat = (acc && acc.lat) || (area && area.lat) || null;
      var lng = (acc && acc.lng) || (area && area.lng) || null;
      return { lat: lat, lng: lng, label: r.name.split(' ')[0], color: col, kind: 'rep', rep: r, st: st, acc: acc, lv: lv };
    });
    var counts = { online: 0, recent: 0, off: 0 };
    points.forEach(function (p) { if (p.st.state === 'online') counts.online++; else if (p.st.state === 'recent') counts.recent++; else counts.off++; });
    var list = points.sort(function (a, b) {
      var o = { online: 0, recent: 1, idle: 2, off: 3 };
      return o[a.st.state] - o[b.st.state];
    }).map(function (p) {
      return '<div class="item" data-action="open-rep" data-id="' + p.rep.id + '" style="cursor:pointer">' +
        '<div class="body"><div class="name">' + UI.esc(p.rep.name) + '</div>' +
        '<div class="meta"><span class="dot ' + (p.st.state === 'online' ? 'ok' : p.st.state === 'recent' ? 'warn' : 'bad') + '"></span>' +
        '<span>' + UI.esc(p.st.label) + '</span>' +
        (p.acc ? '<span>آخر موقع: ' + UI.esc(p.acc.name) + '</span>' : '<span>لم يسجل زيارة</span>') + '</div></div>' +
        '<div class="side"><span class="xs muted">' + (p.lv ? U.hhmm(p.lv.startAt) : '—') + '</span></div></div>';
    }).join('');

    return '<div class="page-head"><div class="t"><h1>أين الجميع الآن</h1><p>آخر موقع مسجّل لكل مندوب — مش تتبع مباشر</p></div></div>' +
      '<div class="grid g3" style="margin-bottom:12px">' +
      UI.stat('نشط الآن', counts.online, 'زيارة في آخر ٣٠ دقيقة') +
      UI.stat('قريب', counts.recent, 'آخر نشاط خلال ٤ ساعات') +
      UI.stat('متوقف', counts.off, 'مفيش نشاط النهاردة') +
      '</div>' +
      '<div class="card tight">' + UI.mapSvg(points) + '</div>' +
      '<div class="card"><div class="card-head"><h3>الترتيب حسب النشاط</h3><span class="sub">' + reps.length + ' مندوب</span></div>' + (list || '<div class="empty">لا يوجد مندوبون</div>') + '</div>';
  };

  /* ---------------- ٣) الاستثناءات ---------------- */
  var EX_LABEL = { fake: 'موقع مزيّف', range: 'خارج النطاق', short: 'مدة قصيرة', late: 'بدء متأخر', unplanned: 'خارج الخطة', rejected: 'مرفوضة', dup: 'زيارة مكررة', zero: 'صفر زيارة', under: 'تحت الحد' };
  pages.exceptions = function (ctx) {
    var user = ctx.user, reps = repsOf(user);
    var date = ctx.query.date || S.db.demoThrough;
    var type = ctx.query.type || 'all';
    var all = M.exceptions(reps.map(function (r) { return r.id; }), date);
    var list = all.filter(function (e) { return type === 'all' || e.type === type; });
    var byType = {};
    all.forEach(function (e) { byType[e.type] = (byType[e.type] || 0) + 1; });

    var rows = list.map(function (e) {
      return '<div class="item" data-action="exc-sheet" data-id="' + (e.visit ? e.visit.id : e.rep.id + '|' + e.type) + '">' +
        '<div class="body"><div class="name">' + UI.esc(e.title) + ' · <span style="font-weight:400">' + UI.esc(e.rep.name) + '</span></div>' +
        '<div class="meta">' + (e.account ? '<span>' + UI.esc(e.account.name) + '</span>' : '') + '<span>' + UI.esc(e.detail) + '</span><span>' + UI.esc(e.when) + '</span></div></div>' +
        '<div class="side"><span class="pill ' + (e.severity === 'high' ? 'bad' : e.severity === 'med' ? 'warn' : '') + '">' + UI.esc(EX_LABEL[e.type] || e.type) + '</span></div></div>';
    }).join('');

    return '<div class="page-head"><div class="t"><h1>قائمة الاستثناءات</h1><p>' + U.fmtDate(date + 'T12:00:00') + ' · ' + all.length + ' حالة تحتاج مراجعة</p></div>' +
      '<button class="btn sm" data-action="export-exceptions">تصدير Excel</button></div>' +
      '<div class="chips" style="margin-bottom:10px">' +
      '<a class="chip ' + (type === 'all' ? 'on' : '') + '" href="#/exceptions?date=' + date + '">الكل (' + all.length + ')</a>' +
      Object.keys(byType).sort(function (a, b) { return byType[b] - byType[a]; }).map(function (t) {
        return '<a class="chip ' + (type === t ? 'on' : '') + '" href="#/exceptions?date=' + date + '&type=' + t + '">' + (EX_LABEL[t] || t) + ' (' + byType[t] + ')</a>';
      }).join('') + '</div>' +
      '<div class="card tight">' + (rows ? '<div class="list">' + rows + '</div>' : '<div class="empty"><span class="big">✓</span>مفيش استثناءات في اليوم ده</div>') + '</div>';
  };

  /* ---------------- ٤) صندوق الموافقات ---------------- */
  pages.approvals = function (ctx) {
    var user = ctx.user, reps = repsOf(user);
    if (user.mustChangePassword) {
      return '<div class="page-head"><div class="t"><h1>صندوق الموافقات</h1></div></div>' +
        '<div class="card"><div class="note bad"><b>مقفول مؤقتًا.</b> لازم تغيّر كلمة السر المؤقتة الأول قبل ما تقدر تعتمد أو ترفض أي زيارة. ' +
        'ده إجراء أمان على مستوى قاعدة البيانات نفسها، مش في الواجهة بس.</div>' +
        '<button class="btn primary wide" style="margin-top:10px" data-action="force-change">تغيير كلمة السر الآن</button></div>';
    }
    var pend = M.pending(reps.map(function (r) { return r.id; }));
    var cards = pend.slice(0, 40).map(function (v) {
      var acc = M.account(v.accountId), rep = M.user(v.repId);
      var dur = U.minutesBetween(v.startAt, v.endAt);
      var flags = [];
      if (v.fakeApp) flags.push('<span class="pill bad">موقع مزيّف: ' + UI.esc(v.fakeApp) + '</span>');
      if (!v.inRange) flags.push('<span class="pill bad">خارج النطاق ' + v.distance + ' م</span>');
      if (dur < 6) flags.push('<span class="pill warn">مدة ' + dur + ' د</span>');
      if (U.hhmm(v.startAt) > S.db.settings.lateStart) flags.push('<span class="pill warn">بدء ' + U.hhmm(v.startAt) + '</span>');
      if (!flags.length) flags.push('<span class="pill ok">دليل سليم</span>');
      return '<div class="card tight" style="margin-bottom:10px">' +
        '<div class="row" style="align-items:flex-start"><div style="flex:1">' +
        '<b>' + UI.esc(rep.name) + '</b> <span class="xs muted">← ' + UI.esc(acc.name) + '</span>' +
        '<div class="xs muted">' + U.fmtDate(v.startAt) + ' · ' + U.hhmm(v.startAt) + '–' + U.hhmm(v.endAt) + ' · ' + dur + ' دقيقة · دقة ' + v.accuracy + ' م</div>' +
        '</div>' + UI.statusPill(v.status) + '</div>' +
        '<div class="row wrap" style="gap:4px;margin:8px 0">' + flags.join('') + '</div>' +
        (v.notes ? '<div class="small" style="background:#f8fafc;border-radius:10px;padding:7px 9px">' + UI.esc(v.notes) + '</div>' : '') +
        '<div class="row" style="gap:6px;margin-top:9px">' +
        '<button class="btn sm ok" data-action="approve-visit" data-id="' + v.id + '">اعتماد</button>' +
        '<button class="btn sm danger" data-action="reject-visit" data-id="' + v.id + '">رفض</button>' +
        '<button class="btn sm ghost" data-action="visit-sheet" data-id="' + v.id + '">التفاصيل</button>' +
        '</div></div>';
    }).join('');

    return '<div class="page-head"><div class="t"><h1>صندوق الموافقات</h1><p>' + pend.length + ' زيارة في انتظار قرارك</p></div>' +
      (pend.length ? '<button class="btn sm" data-action="bulk-approve">اعتماد الكل…</button>' : '') + '</div>' +
      (pend.length ? cards : '<div class="card empty"><span class="big">✓</span>مفيش زيارات معلّقة. كل حاجة معمول لها قرار.</div>');
  };

  /* ---------------- ٥) كارت المندوب ---------------- */
  pages.rep = function (ctx) {
    var id = ctx.params.id;
    var rep = M.user(id);
    if (!rep) return '<div class="card empty">مندوب غير موجود</div>';
    var cov = M.coverage(id), adh = M.adherence(id), st = M.salesVsTarget(id, S.db.cycle.id);
    var visits = M.visitsOf(id).sort(function (a, b) { return a.startAt < b.startAt ? 1 : -1; });
    var cycleVisits = visits.filter(function (v) { return v.date >= S.db.cycle.start; });
    var perDay = U.isWorking(new Date()) ? cycleVisits.length : cycleVisits.length;
    var workingDays = 0, d = U.parseYmd(S.db.cycle.start);
    while (U.ymd(d) <= S.db.demoThrough) { if (U.isWorking(d)) workingDays++; d = U.addDays(d, 1); }
    var excCount = M.exceptions([id], S.db.demoThrough).length;
    var mgr = M.managerOf(rep);
    var prods = st.rows.map(function (r) {
      return { label: r.product ? r.product.name : '—', value: r.pct + '٪ · ' + UI.num(r.sold) + ' / ' + UI.num(r.target), pct: r.pct, cls: r.pct >= 100 ? 'ok' : r.pct >= 70 ? '' : 'warn' };
    });
    var last = visits.slice(0, 12).map(function (v) {
      var acc = M.account(v.accountId);
      return '<div class="item" data-action="visit-sheet" data-id="' + v.id + '" style="cursor:pointer">' +
        '<div class="body"><div class="name">' + UI.esc(acc.name) + '</div>' +
        '<div class="meta"><span>' + U.fmtDate(v.startAt) + '</span><span>' + U.hhmm(v.startAt) + '</span><span>' + U.minutesBetween(v.startAt, v.endAt) + ' د</span></div></div>' +
        '<div class="side">' + UI.statusPill(v.status) + '</div></div>';
    }).join('');

    return '<div class="page-head"><div class="t"><h1>' + UI.esc(rep.name) + '</h1><p>' + RC.ROLES[rep.role].label + ' · ' + UI.esc(M.area(rep.areaId).name) + ' · تابع لـ ' + UI.esc(mgr ? mgr.name : '—') + '</p></div>' +
      '<button class="btn sm" data-action="export-rep" data-id="' + id + '">تصدير</button></div>' +
      '<div class="grid g4" style="margin-bottom:12px">' +
      UI.stat('تغطية الدورة', cov.pct + '٪', cov.got + ' من ' + cov.need + ' زيارة مستحقة') +
      UI.stat('التزام بالخطة', adh.pct + '٪', adh.done + ' من ' + adh.total) +
      UI.stat('زيارات/يوم عمل', (workingDays ? (cycleVisits.length / workingDays).toFixed(1) : 0), cycleVisits.length + ' زيارة في الدورة') +
      UI.stat('مبيعات/هدف', st.pct + '٪', UI.money(st.sold)) +
      '</div>' +
      '<div class="card"><div class="card-head"><h3>التغطية مقابل التكرار</h3><span class="sub">' + cov.got + ' من ' + cov.need + ' زيارة مستحقة</span></div>' +
      UI.progress(cov.got, cov.need || 1, cov.freqPct >= 80 ? 'ok' : cov.freqPct >= 50 ? '' : 'warn') +
      '<p class="xs muted" style="margin-top:6px">كل حساب له درجة تكرار حسب فئته؛ الرقم بيقيس اللي اتنفذ من المستحق في الدورة.</p></div>' +
      '<div class="card"><div class="card-head"><h3>مبيعات مقابل الهدف</h3><span class="sub">' + UI.money(st.sold) + ' / ' + UI.money(st.target) + '</span></div>' + UI.hbar(prods) + '</div>' +
      '<div class="card"><div class="card-head"><h3>زيارات آخر ١٤ يوم</h3><span class="sub">الاستثناءات: ' + excCount + '</span></div>' + UI.columnsChart(M.visitsPerDay(id, 14), { target: 6 }) + '</div>' +
      '<div class="card"><div class="card-head"><h3>آخر الزيارات</h3><a class="btn sm ghost" href="#/visits">الكل</a></div>' + (last || '<div class="empty">لا زيارات</div>') + '</div>';
  };

  /* ---------------- التقارير ---------------- */
  pages.reports = function (ctx) {
    var user = ctx.user, reps = repsOf(user);
    var tab = ctx.query.tab || 'coverage';
    var tabs = [['coverage', 'التغطية'], ['sales', 'مبيعات/هدف'], ['daily', 'زيارات يوم بيوم'], ['adherence', 'الالتزام بالخطة']];
    var body = '';

    if (tab === 'coverage') {
      var rows = reps.map(function (r) {
        var c = M.coverage(r.id);
        return { r: r, c: c };
      }).sort(function (a, b) { return a.c.pct - b.c.pct; });
      body = '<div class="card tight"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>المندوب</th><th>حسابات</th><th>مغطّى</th><th>مستحق</th><th>النسبة</th></tr></thead><tbody>' +
        rows.map(function (x) {
          return '<tr class="click" data-action="open-rep" data-id="' + x.r.id + '"><td><b class="small">' + UI.esc(x.r.name) + '</b></td>' +
            '<td class="mono">' + x.c.accounts + '</td><td class="mono">' + x.c.coveredAccounts + '</td><td class="mono">' + x.c.dueAccounts + '</td>' +
            '<td><span class="pill ' + (x.c.pct >= 80 ? 'ok' : x.c.pct >= 60 ? 'warn' : 'bad') + '">' + x.c.pct + '٪</span></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    } else if (tab === 'sales') {
      var tot = { t: 0, s: 0 };
      var rows2 = reps.map(function (r) {
        var st = M.salesVsTarget(r.id, S.db.cycle.id);
        tot.t += st.target; tot.s += st.sold;
        return { r: r, st: st };
      }).sort(function (a, b) { return b.st.pct - a.st.pct; });
      body = '<div class="grid g2" style="margin-bottom:12px">' + UI.stat('إجمالي الهدف', UI.money(tot.t), 'الدورة الحالية') +
        UI.stat('إجمالي المبيعات', UI.money(tot.s), (tot.t ? Math.round(tot.s / tot.t * 100) : 0) + '٪ من الهدف') + '</div>' +
        '<div class="card tight"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>المندوب</th><th>المبيعات</th><th>الهدف</th><th>النسبة</th></tr></thead><tbody>' +
        rows2.map(function (x) {
          return '<tr class="click" data-action="open-rep" data-id="' + x.r.id + '"><td><b class="small">' + UI.esc(x.r.name) + '</b></td>' +
            '<td class="mono">' + UI.num(x.st.sold) + '</td><td class="mono">' + UI.num(x.st.target) + '</td>' +
            '<td><span class="pill ' + (x.st.pct >= 100 ? 'ok' : x.st.pct >= 70 ? 'warn' : 'bad') + '">' + x.st.pct + '٪</span></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    } else if (tab === 'daily') {
      var days = [], now = new Date();
      for (var i = 13; i >= 0; i--) {
        var d = U.addDays(now, -i), key = U.ymd(d);
        var n = M.visitsIn(reps.map(function (r) { return r.id; }), key, key).length;
        days.push({ date: key, label: U.fmtDateShort(d.toISOString()), count: n });
      }
      body = '<div class="card"><div class="card-head"><h3>إجمالي الزيارات يوم بيوم</h3></div>' + UI.columnsChart(days, { target: reps.length * 5 }) + '</div>' +
        '<div class="card tight"><table class="tbl"><thead><tr><th>اليوم</th><th>زيارات</th></tr></thead><tbody>' +
        days.slice().reverse().map(function (x) { return '<tr><td class="small">' + U.fmtDate(x.date + 'T12:00:00') + '</td><td class="mono">' + x.count + '</td></tr>'; }).join('') +
        '</tbody></table></div>';
    } else {
      var rows3 = reps.map(function (r) { return { r: r, a: M.adherence(r.id) }; }).sort(function (a, b) { return a.a.pct - b.a.pct; });
      body = '<div class="card tight"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>المندوب</th><th>تم</th><th>مخطط</th><th>النسبة</th></tr></thead><tbody>' +
        rows3.map(function (x) {
          return '<tr class="click" data-action="open-rep" data-id="' + x.r.id + '"><td><b class="small">' + UI.esc(x.r.name) + '</b></td>' +
            '<td class="mono">' + x.a.done + '</td><td class="mono">' + x.a.total + '</td>' +
            '<td><span class="pill ' + (x.a.pct >= 85 ? 'ok' : x.a.pct >= 70 ? 'warn' : 'bad') + '">' + x.a.pct + '٪</span></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    }

    return '<div class="page-head"><div class="t"><h1>التقارير</h1><p>الدورة الحالية · حتى ' + U.fmtDate(S.db.demoThrough + 'T12:00:00') + '</p></div>' +
      '<button class="btn sm" data-action="export-report" data-tab="' + tab + '">تصدير Excel</button></div>' +
      '<div class="chips" style="margin-bottom:10px">' + tabs.map(function (t) {
        return '<a class="chip ' + (tab === t[0] ? 'on' : '') + '" href="#/reports?tab=' + t[0] + '">' + t[1] + '</a>';
      }).join('') + '</div>' + body;
  };

  global.RC.pages = Object.assign(pages, global.RC.pages || {});
  global.RC.EX_LABEL = EX_LABEL;
})(window);
