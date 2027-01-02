/* ============================================================
   ريب كوتش — المزيد، الإعدادات، سجل التدقيق، والنوافذ المنبثقة
   ============================================================ */
(function (global) {
  'use strict';
  var U = RC.util, M = RC.M, S = RC.Store;
  var pages = global.RC.pages || {};

  /* ---------------- المزيد ---------------- */
  pages.more = function (ctx) {
    var u = ctx.user;
    var tiles = [
      ['#/reports', '◫', 'التقارير', 'تغطية، مبيعات، التزام، زيارات'],
      ['#/plans', '▤', 'خطط اليوم', 'مين سلّم خطته ومين لأ'],
      ['#/accounts', '⌂', 'شبكة الحسابات', 'كل الحسابات والفلاتر'],
      ['#/visits', '☰', 'كل الزيارات', 'سجل الزيارات والموافقات'],
      ['#/settings', '⚙', 'الإعدادات والبيانات الأساسية', 'مستخدمون، منتجات، أهداف'],
      ['#/audit', '⟲', 'سجل التدقيق', 'آخر العمليات'],
      ['#/me', '◔', 'حسابي', 'بياناتك الشخصية']
    ];
    return '<div class="page-head"><div class="t"><h1>المزيد</h1><p>' + UI.esc(u.name) + ' · ' + RC.ROLES[u.role].label + '</p></div></div>' +
      '<div class="grid g2">' + tiles.map(function (t) {
        return '<a class="tile" href="' + t[0] + '"><span class="ic">' + t[1] + '</span><span class="tx"><b>' + t[2] + '</b><span>' + t[3] + '</span></span><span class="muted">›</span></a>';
      }).join('') + '</div>' +
      '<div class="card" style="margin-top:12px"><div class="row"><div style="flex:1"><b>إعادة تعيين البيانات</b><p class="xs muted">يمسح الزيارات المسجلة ويرجع للبيانات التجريبية.</p></div>' +
      '<button class="btn sm" data-action="reset-demo">إعادة تعيين</button></div></div>';
  };

  /* ---------------- الإعدادات ---------------- */
  pages.settings = function (ctx) {
    var u = ctx.user;
    if (u.role === 'rep') return '<div class="card empty">الإعدادات متاحة للمديرين فقط.</div>';
    var db = S.db;
    var users = db.users.slice().sort(function (a, b) { return RC.ROLES[b.role].level - RC.ROLES[a.role].level; });
    var uRows = users.map(function (x) {
      var mgr = x.managerId ? M.user(x.managerId) : null;
      return '<tr><td><b class="small">' + UI.esc(x.name) + '</b><br><span class="xs muted">' + UI.esc(x.phone) + '</span></td>' +
        '<td><span class="pill">' + RC.ROLES[x.role].label + '</span></td>' +
        '<td class="xs">' + (mgr ? UI.esc(mgr.name) : '—') + '</td>' +
        '<td class="xs">' + (x.areaId && M.area(x.areaId) ? UI.esc(M.area(x.areaId).name) : '—') + '</td>' +
        '<td><button class="btn sm ghost" data-action="edit-user" data-id="' + x.id + '">تعديل</button></td></tr>';
    }).join('');

    var pRows = db.products.map(function (p) {
      return '<tr><td class="small">' + UI.esc(p.name) + '</td><td class="xs">' + UI.esc(M.line(p.lineId).name) + '</td><td class="xs muted">' + UI.esc(p.ingredient) + '</td></tr>';
    }).join('');

    var repOpts = M.repsUnder(u.id);
    var tRows = (repOpts.length ? repOpts : M.repsUnder(db.users[0].id)).slice(0, 6).map(function (r) {
      var st = M.salesVsTarget(r.id, db.cycle.id);
      return '<tr><td class="small">' + UI.esc(r.name) + '</td><td class="mono xs">' + UI.num(st.target) + '</td><td class="mono xs">' + UI.num(st.sold) + '</td>' +
        '<td><button class="btn sm ghost" data-action="edit-targets" data-id="' + r.id + '">تعديل</button></td></tr>';
    }).join('');

    return '<div class="page-head"><div class="t"><h1>الإعدادات والبيانات الأساسية</h1><p>كل اللي في Live Rep مش متاح لحسابك — هنا متاح.</p></div></div>' +
      '<div class="card"><div class="card-head"><h3>المستخدمون (' + users.length + ')</h3><button class="btn sm primary" data-action="edit-user" data-id="">＋ مستخدم</button></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>الاسم</th><th>الدور</th><th>المدير</th><th>المنطقة</th><th></th></tr></thead><tbody>' + uRows + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-head"><h3>إعدادات الزيارة</h3></div>' +
      '<div class="grid g3">' +
      '<div class="field"><label>نطاق القبول (متر)</label><input class="input" id="set-geo" type="number" value="' + db.settings.geofence + '"></div>' +
      '<div class="field"><label>الحد اليومي للزيارات</label><input class="input" id="set-min" type="number" value="' + db.settings.minDailyVisits + '"></div>' +
      '<div class="field"><label>أقصى وقت بدء مقبول</label><input class="input" id="set-late" type="time" value="' + db.settings.lateStart + '"></div>' +
      '</div><button class="btn primary" data-action="save-settings">حفظ الإعدادات</button></div>' +
      '<div class="card"><div class="card-head"><h3>الدورة الحالية</h3><span class="sub">' + db.cycle.days + ' يوم عمل</span></div>' +
      '<div class="kv"><div class="k">من</div><div class="v">' + U.fmtDate(db.cycle.start + 'T12:00:00') + '</div>' +
      '<div class="k">إلى</div><div class="v">' + U.fmtDate(db.cycle.end + 'T12:00:00') + '</div>' +
      '<div class="k">أيام العمل</div><div class="v">' + db.settings.workdays + '</div></div></div>' +
      '<div class="card"><div class="card-head"><h3>المنتجات والخطوط</h3></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>المنتج</th><th>الخط</th><th>المادة الفعالة</th></tr></thead><tbody>' + pRows + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-head"><h3>الأهداف (عينة)</h3><span class="sub">لكل مندوب ومنتج</span></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>المندوب</th><th>الهدف</th><th>المبيعات</th><th></th></tr></thead><tbody>' + (tRows || '<tr><td colspan="4" class="empty">لا يوجد</td></tr>') + '</tbody></table></div></div>';
  };

  /* ---------------- سجل التدقيق ---------------- */
  pages.audit = function (ctx) {
    var u = ctx.user;
    if (u.role === 'rep') return '<div class="card empty">سجل التدقيق متاح للمديرين.</div>';
    var rows = S.db.audit.slice(0, 15).map(function (a) {
      return '<div class="ev"><div class="row"><b class="small">' + UI.esc(a.action) + '</b><span class="spacer"></span><span class="xs muted">' + U.hhmm(a.at) + ' · ' + U.fmtDateShort(a.at) + '</span></div>' +
        '<div class="xs muted">' + UI.esc(a.userName) + ' — ' + UI.esc(a.detail || '') + '</div></div>';
    }).join('');
    return '<div class="page-head"><div class="t"><h1>سجل التدقيق</h1><p>آخر ١٥ عملية من ' + S.db.audit.length + ' — الباقي محفوظ في قاعدة البيانات</p></div></div>' +
      '<div class="card"><div class="timeline">' + (rows || '<div class="empty">لا يوجد نشاط</div>') + '</div></div>';
  };

  /* ---------------- نوافذ منبثقة ---------------- */
  function visitSheet(id) {
    var v = S.db.visits.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    var acc = M.account(v.accountId), rep = M.user(v.repId);
    var doc = v.physicianId ? M.physician(v.physicianId) : null;
    var prods = (v.productIds || []).map(function (p) { return (M.product(p) || {}).name; }).filter(Boolean);
    var dur = U.minutesBetween(v.startAt, v.endAt);
    var html = '<div class="row" style="margin-bottom:8px">' + UI.statusPill(v.status) +
      (v.fakeApp ? '<span class="pill bad">' + UI.esc(v.fakeApp) + '</span>' : '') +
      '<span class="pill ' + (v.inRange ? 'ok' : 'bad') + '">' + (v.inRange ? 'داخل النطاق' : 'خارج النطاق ' + v.distance + ' م') + '</span>' +
      '<span class="pill">دقة ' + v.accuracy + ' م</span></div>' +
      '<div class="kv">' +
      '<div class="k">المندوب</div><div class="v">' + UI.esc(rep.name) + '</div>' +
      '<div class="k">الحساب</div><div class="v">' + UI.esc(acc.name) + '</div>' +
      '<div class="k">الطبيب</div><div class="v">' + (doc ? UI.esc(doc.name) + ' · ' + UI.esc(doc.specialty) : 'بدون') + '</div>' +
      '<div class="k">التاريخ</div><div class="v">' + U.fmtDate(v.startAt) + '</div>' +
      '<div class="k">الوقت</div><div class="v mono">' + U.hhmm(v.startAt) + ' – ' + U.hhmm(v.endAt) + ' (' + dur + ' د)</div>' +
      '<div class="k">المنتجات</div><div class="v">' + (prods.join(' · ') || '—') + '</div>' +
      '<div class="k">ملاحظة</div><div class="v">' + UI.esc(v.notes || '—') + '</div>' +
      '<div class="k">هدف قادم</div><div class="v">' + UI.esc(v.nextGoal || '—') + '</div>' +
      (v.rejectReason ? '<div class="k">سبب الرفض</div><div class="v">' + UI.esc(v.rejectReason) + '</div>' : '') +
      (v.approvedBy ? '<div class="k">اعتمدها</div><div class="v">' + UI.esc((M.user(v.approvedBy) || {}).name || '—') + '</div>' : '') +
      '</div>' +
      (v.status === 'pending' ? '<div class="row" style="gap:6px;margin-top:12px"><button class="btn ok" data-action="approve-visit" data-id="' + v.id + '">اعتماد</button>' +
        '<button class="btn danger" data-action="reject-visit" data-id="' + v.id + '">رفض</button></div>' : '');
    UI.openSheet('تفاصيل الزيارة', html);
  }

  function accountSheet(id) {
    var a = M.account(id);
    if (!a) return;
    var vs = S.db.visits.filter(function (v) { return v.accountId === id; }).sort(function (x, y) { return x.startAt < y.startAt ? 1 : -1; });
    var owner = M.user(a.ownerIds[0]);
    var docs = S.db.physicians.filter(function (p) { return p.accountId === id; });
    var cycle = vs.filter(function (v) { return v.date >= S.db.cycle.start; }).length;
    var need = a.freq[a.lineIds[0]] || 1;
    var html = '<div class="row wrap" style="margin-bottom:8px">' + UI.typeBadge(a.type) + UI.classBadge(a.class) +
      '<span class="pill">' + UI.esc(M.area(a.areaId).name) + '</span>' +
      '<span class="pill ' + (cycle >= need ? 'ok' : 'warn') + '">' + cycle + '/' + need + ' في الدورة</span></div>' +
      '<div class="kv"><div class="k">العنوان</div><div class="v">' + UI.esc(a.address) + '</div>' +
      '<div class="k">المندوب</div><div class="v">' + UI.esc(owner ? owner.name : '—') + '</div>' +
      '<div class="k">الخطوط</div><div class="v">' + a.lineIds.map(function (l) { return UI.esc(M.line(l).name) + ' (' + (a.freq[l] || 1) + ')'; }).join(' · ') + '</div>' +
      (a.specialities.length ? '<div class="k">التخصصات</div><div class="v">' + UI.esc(a.specialities.join(' · ')) + '</div>' : '') +
      '<div class="k">إحداثيات</div><div class="v mono xs">' + a.lat + ', ' + a.lng + '</div></div>' +
      (docs.length ? '<h3 style="margin:12px 0 6px">الأطباء (' + docs.length + ')</h3>' +
        docs.map(function (d) {
          return '<div class="item"><div class="body"><div class="name" style="font-size:13px">' + UI.esc(d.name) + '</div>' +
            '<div class="meta"><span>' + UI.esc(d.specialty) + '</span><span>' + UI.esc(d.ladder) + '</span>' + (d.kol ? '<span class="pill brand">KOL</span>' : '') + '</div></div></div>';
        }).join('') : '') +
      '<h3 style="margin:12px 0 6px">آخر الزيارات</h3>' +
      (vs.slice(0, 6).map(function (v) {
        return '<div class="item"><div class="body"><div class="name" style="font-size:13px">' + U.fmtDate(v.startAt) + ' · ' + U.hhmm(v.startAt) + '</div>' +
          '<div class="meta"><span>' + UI.esc((M.user(v.repId) || {}).name || '') + '</span><span>' + U.minutesBetween(v.startAt, v.endAt) + ' د</span></div></div>' +
          '<div class="side">' + UI.statusPill(v.status) + '</div></div>';
      }).join('') || '<div class="empty">لا زيارات</div>');
    UI.openSheet(a.name, html);
  }

  function userForm(id) {
    var u = id ? M.user(id) : null;
    var db = S.db;
    var roles = Object.keys(RC.ROLES).map(function (r) {
      return '<option value="' + r + '"' + (u && u.role === r ? ' selected' : '') + '>' + RC.ROLES[r].label + '</option>';
    }).join('');
    var mgrs = db.users.filter(function (x) { return x.role !== 'rep' && (!u || x.id !== u.id); }).map(function (x) {
      return '<option value="' + x.id + '"' + (u && u.managerId === x.id ? ' selected' : '') + '>' + UI.esc(x.name) + ' — ' + RC.ROLES[x.role].label + '</option>';
    }).join('');
    var areas = db.areas.map(function (a) {
      return '<option value="' + a.id + '"' + (u && u.areaId === a.id ? ' selected' : '') + '>' + UI.esc(a.name) + ' (' + UI.esc(a.gov) + ')</option>';
    }).join('');
    var lines = db.lines.map(function (l) {
      var on = u && u.lineIds.indexOf(l.id) >= 0;
      return '<label class="row small" style="gap:6px;margin-bottom:4px"><input type="checkbox" class="line-chk" value="' + l.id + '"' + (on ? ' checked' : '') + '> ' + UI.esc(l.name) + '</label>';
    }).join('');
    UI.openSheet(u ? 'تعديل مستخدم' : 'مستخدم جديد',
      '<div class="field"><label>الاسم</label><input class="input" id="u-name" value="' + UI.esc(u ? u.name : '') + '"></div>' +
      '<div class="field"><label>الدور</label><select class="input" id="u-role">' + roles + '</select></div>' +
      '<div class="field"><label>المدير المباشر</label><select class="input" id="u-mgr"><option value="">بدون</option>' + mgrs + '</select></div>' +
      '<div class="field"><label>المنطقة</label><select class="input" id="u-area">' + areas + '</select></div>' +
      '<div class="field"><label>الهاتف</label><input class="input" id="u-phone" value="' + UI.esc(u ? u.phone : '') + '"></div>' +
      '<div class="field"><label>الخطوط</label>' + lines + '</div>' +
      '<button class="btn primary wide" data-action="save-user" data-id="' + (u ? u.id : '') + '">حفظ</button>');
  }

  function targetsForm(repId) {
    var rep = M.user(repId);
    var ts = S.db.targets.filter(function (t) { return t.repId === repId && t.cycleId === S.db.cycle.id; });
    UI.openSheet('أهداف ' + rep.name,
      ts.map(function (t) {
        var p = M.product(t.productId);
        return '<div class="card tight"><b class="small">' + UI.esc(p.name) + '</b>' +
          '<div class="grid g3" style="margin-top:6px">' +
          '<div class="field" style="margin:0"><label>AM</label><input class="input" type="number" data-t="' + t.id + '" data-f="am" value="' + t.am + '"></div>' +
          '<div class="field" style="margin:0"><label>PM</label><input class="input" type="number" data-t="' + t.id + '" data-f="pm" value="' + t.pm + '"></div>' +
          '<div class="field" style="margin:0"><label>PH</label><input class="input" type="number" data-t="' + t.id + '" data-f="ph" value="' + t.ph + '"></div>' +
          '</div></div>';
      }).join('') + '<button class="btn primary wide" data-action="save-targets" data-id="' + repId + '">حفظ الأهداف</button>');
  }

  function excSheet(key) {
    if (key.indexOf('|') > 0) {
      var parts = key.split('|');
      var rep = M.user(parts[0]);
      UI.openSheet('استثناء', '<div class="kv"><div class="k">المندوب</div><div class="v">' + UI.esc(rep.name) + '</div>' +
        '<div class="k">النوع</div><div class="v">' + UI.esc(RC.EX_LABEL[parts[1]] || parts[1]) + '</div></div>' +
        '<p class="small muted" style="margin-top:10px">افتح كارت المندوب لمتابعة يومه بالكامل.</p>' +
        '<a class="btn primary wide" href="#/rep/' + rep.id + '" data-action="close-sheet">كارت المندوب</a>');
      return;
    }
    visitSheet(key);
  }

  /* ---------------- نافذة القائمة ---------------- */
  function menuSheet(user) {
    var items = [];
    if (user.role !== 'rep') items.push(['#/reports', 'التقارير'], ['#/accounts', 'شبكة الحسابات'], ['#/settings', 'الإعدادات'], ['#/audit', 'سجل التدقيق']);
    items.push(['#/me', 'حسابي']);
    UI.openSheet(user.name,
      '<div class="kv" style="margin-bottom:10px"><div class="k">الدور</div><div class="v">' + RC.ROLES[user.role].label + '</div>' +
      (user.areaId && M.area(user.areaId) ? '<div class="k">المنطقة</div><div class="v">' + UI.esc(M.area(user.areaId).name) + '</div>' : '') +
      '<div class="k">الهاتف</div><div class="v mono">' + UI.esc(user.phone) + '</div></div>' +
      items.map(function (i) { return '<a class="tile" href="' + i[0] + '" data-action="close-sheet" style="margin-bottom:6px"><span class="tx"><b>' + i[1] + '</b></span><span class="muted">›</span></a>'; }).join('') +
      '<button class="btn wide danger" style="margin-top:8px" data-action="logout">خروج</button>');
  }

  global.RC.pages = Object.assign(pages, global.RC.pages || {});
  global.RC.sheets = { visit: visitSheet, account: accountSheet, user: userForm, targets: targetsForm, exc: excSheet, menu: menuSheet };
})(window);
