/* ============================================================
   ريب كوتش — الراوتر والأحداث
   ============================================================ */
(function (global) {
  'use strict';
  var U = RC.util, M = RC.M, S = RC.Store, P = RC.pages;
  var app = document.getElementById('app');
  var selectedLogin = null;
  var draft = { prods: [], samples: {}, doc: null };
  var timerHandle = null;
  var cloudReady = false, cloudErr = '', needPassword = false;

  /* ---------- المسار ---------- */
  function parseHash() {
    var h = location.hash.replace(/^#/, '') || '/today';
    var qi = h.indexOf('?');
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var query = {};
    if (qi >= 0) {
      h.slice(qi + 1).split('&').forEach(function (kv) {
        if (!kv) return;
        var p = kv.split('=');
        query[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
      });
    }
    if (path.charAt(0) !== '/') path = '/' + path;
    return { path: path, query: query };
  }
  function go(hash) { location.hash = hash; }

  function resolve(path, user) {
    var m;
    if (path === '/today' || path === '/') return user.role === 'rep' ? { fn: P.today, key: '/today' } : { fn: P.team, key: '/team' };
    if (path === '/visit/new') return user.role === 'rep' ? { fn: P.visitStart, key: '/visit/new' } : { fn: P.team, key: '/team' };
    if (path === '/visit/start') return { fn: P.visitStart, key: '/visit/new' };
    if (path === '/visit/end') return { fn: P.visitEnd, key: '/visit/new' };
    if (path === '/plan') return { fn: P.plan, key: '/today' };
    if (path === '/plans') return { fn: P.plans, key: '/team' };
    if (path === '/visits') return { fn: P.visits, key: '/visits' };
    if (path === '/accounts') return { fn: P.accounts, key: '/accounts' };
    if (path === '/me') return { fn: P.me, key: '/me' };
    if (path === '/team') return { fn: P.team, key: '/team' };
    if (path === '/map') return { fn: P.map, key: '/map' };
    if (path === '/exceptions') return { fn: P.exceptions, key: '/exceptions' };
    if (path === '/approvals') return { fn: P.approvals, key: '/approvals' };
    if ((m = path.match(/^\/rep\/(.+)$/))) return { fn: P.rep, key: '/team', params: { id: m[1] } };
    if (path === '/reports') return { fn: P.reports, key: '/reports' };
    if (path === '/more') return { fn: P.more, key: '/more' };
    if (path === '/settings') return { fn: P.settings, key: '/more' };
    if (path === '/audit') return { fn: P.audit, key: '/more' };
    return { fn: user.role === 'rep' ? P.today : P.team, key: user.role === 'rep' ? '/today' : '/team' };
  }

  /* ---------- رسم ---------- */
  function render() {
    if (global.Cloud && Cloud.enabled() && !cloudReady) {
      app.innerHTML = Cloud.loginPage(cloudErr);
      decorate();
      return;
    }
    if (global.Cloud && Cloud.enabled() && needPassword) {
      var me = S.session() ? M.user(S.session().userId) : null;
      app.innerHTML = Cloud.passwordPage(me, cloudErr);
      decorate();
      return;
    }
    var s = S.session();
    if (!s) { app.innerHTML = P.login(); bindLoginSearch(); decorate(); return; }
    var user = M.user(s.userId);
    if (!user) { S.logout(); app.innerHTML = P.login(); decorate(); return; }
    var r = parseHash();
    var res = resolve(r.path, user);
    if (user.role === 'rep' && ['/team', '/plans', '/map', '/exceptions', '/approvals', '/settings', '/audit'].indexOf(r.path) >= 0) {
      go('#/today'); return;
    }
    var html;
    try { html = res.fn({ user: user, query: r.query, params: res.params || {} }); }
    catch (e) {
      console.error(e);
      html = '<div class="card"><div class="note bad">حصل خطأ في عرض الشاشة: ' + UI.esc(e.message) + '</div></div>';
    }
    app.innerHTML = UI.layout(user, res.key, html, {});
    afterRender(user, r);
  }

  function decorate() {
    /* اجعل أي عنصر قابل للنقر متاحًا للكيبورد وقارئ الشاشة */
    document.querySelectorAll('[data-action]').forEach(function (el) {
      if (!/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
        el.setAttribute('role', 'button');
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      }
    });
  }

  function afterRender(user, r) {
    decorate();
    if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
    var t = document.getElementById('visit-timer');
    if (t) {
      var act = RC.visitDraft.activeVisit();
      if (act) {
        timerHandle = setInterval(function () {
          var el = document.getElementById('visit-timer');
          if (!el) { clearInterval(timerHandle); return; }
          var secs = Math.max(0, Math.floor((Date.now() - new Date(act.startAt).getTime()) / 1000));
          el.textContent = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
        }, 1000);
      }
    }
    var search = document.getElementById('acc-search');
    if (search) {
      var deb;
      search.addEventListener('input', function () {
        clearTimeout(deb);
        var v = search.value;
        deb = setTimeout(function () {
          var q = new URLSearchParams(location.hash.split('?')[1] || '');
          if (v) q.set('q', v); else q.delete('q');
          var base = location.hash.split('?')[0];
          location.hash = base + (q.toString() ? '?' + q.toString() : '');
          var el = document.getElementById('acc-search');
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        }, 320);
      });
    }
    var psearch = document.getElementById('plan-search');
    if (psearch) {
      psearch.addEventListener('input', function () {
        var v = psearch.value.trim();
        document.querySelectorAll('#plan-list .plan-row').forEach(function (row) {
          row.style.display = (!v || row.textContent.indexOf(v) >= 0) ? '' : 'none';
        });
      });
    }
    window.scrollTo({ top: 0 });
  }

  function bindLoginSearch() {
    var s = document.getElementById('login-search');
    if (!s) return;
    s.addEventListener('input', function () {
      var v = s.value.trim();
      document.querySelectorAll('#login-list .acct').forEach(function (el) {
        el.style.display = (!v || el.textContent.indexOf(v) >= 0) ? '' : 'none';
      });
    });
  }

  /* ---------- أحداث ---------- */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');
    var user = (S.session() && M.user(S.session().userId)) || null;

    switch (a) {
      case 'close-sheet': UI.closeSheet(); break;
      case 'menu': if (user) RC.sheets.menu(user); break;
      case 'pick-login':
        selectedLogin = id;
        document.querySelectorAll('#login-list .acct').forEach(function (x) { x.classList.remove('on'); });
        el.classList.add('on');
        break;
      case 'do-login': {
        var pass = (document.getElementById('login-pass') || {}).value;
        if (!selectedLogin) return UI.toast('اختار حساب أولًا');
        if (pass !== '1234') return UI.toast('كلمة السر التجريبية هي 1234');
        S.login(selectedLogin);
        var u = M.user(selectedLogin);
        go(u.role === 'rep' ? '#/today' : '#/team');
        render();
        UI.toast('أهلًا ' + u.name.split(' ')[0]);
        break;
      }
      case 'logout':
        if (global.Cloud && Cloud.enabled()) { Cloud.signOut().then(function () { cloudReady = false; S.logout(); UI.closeSheet(); render(); }); break; }
        S.logout(); UI.closeSheet(); selectedLogin = null; go('#/today'); render(); break;
      case 'force-change': needPassword = true; render(); break;
      case 'save-password': {
        var p1 = (document.getElementById('np1') || {}).value || '';
        var p2 = (document.getElementById('np2') || {}).value || '';
        if (p1.length < 10) { cloudErr = 'كلمة السر لازم 10 أحرف على الأقل'; render(); break; }
        if (p1 !== p2) { cloudErr = 'كلمتا السر مش متطابقتين'; render(); break; }
        var btnP = el; btnP.disabled = true; btnP.textContent = 'جاري الحفظ…';
        Cloud.changePassword(p1).then(function () {
          cloudErr = ''; needPassword = false;
          return Cloud.hydrate().then(function (db) {
            S.replaceDb(db); cloudReady = true; render();
            UI.toast('تم تغيير كلمة السر — أهلًا بيك');
          });
        }).catch(function (e) {
          var msg = (e && e.message) || '';
          if (/session/i.test(msg) || /الجلسة/.test(msg)) {
            /* الجلسة انتهت أو قديمة: نرجّعه لشاشة الدخول بدل ما يفضل عالق */
            Cloud.signOut().then(function () {}).catch(function () {});
            S.logout(); cloudReady = false; needPassword = false;
            cloudErr = 'انتهت الجلسة — سجّل الدخول تاني بنفس كلمة السر المؤقتة';
            render(); return;
          }
          cloudErr = 'تعذّر تغيير كلمة السر: ' + msg; render();
        });
        break;
      }
      case 'cloud-login': {
        var em = (document.getElementById('cl-email') || {}).value;
        var pw = (document.getElementById('cl-pass') || {}).value;
        if (!em || !pw) { UI.toast('اكتب الإيميل وكلمة السر'); break; }
        var btn = el; btn.disabled = true; btn.textContent = 'جاري الدخول…';
        Cloud.signIn(em, pw).then(function (res) {
          if (res.error) throw new Error(res.error.message);
          return Cloud.hydrate().then(function (db) {
            S.replaceDb(db); S.login(res.data.user.id); cloudReady = true; cloudErr = '';
            var me = db.users.filter(function (u) { return u.id === res.data.user.id; })[0];
            needPassword = !!(me && me.mustChangePassword);
            render();
            if (!needPassword) UI.toast('أهلًا');
          });
        }).catch(function (e) { cloudErr = 'تعذّر الدخول: ' + e.message; render(); });
        break;
      }
      case 'pick-doc': {
        document.querySelectorAll('#doc-pick .chip').forEach(function (c) { c.classList.remove('on'); });
        el.classList.add('on');
        draft.doc = id || null;
        break;
      }
      case 'start-visit': startVisit(user, el.getAttribute('data-acc'), el.getAttribute('data-plan')); break;
      case 'end-visit': go('#/visit/end'); break;
      case 'cancel-visit':
        UI.openSheet('إلغاء الزيارة', '<p class="small">هتتشال الزيارة الجارية ومش هتتسجل. متأكد؟</p>' +
          '<div class="row" style="gap:6px;margin-top:12px"><button class="btn danger" data-action="confirm-cancel">نعم، إلغاء</button>' +
          '<button class="btn ghost" data-action="close-sheet">رجوع</button></div>');
        break;
      case 'confirm-cancel': RC.visitDraft.clearActive(); UI.closeSheet(); UI.toast('تم إلغاء الزيارة'); go('#/today'); render(); break;
      case 'toggle-prod': {
        var pid = id;
        var i = draft.prods.indexOf(pid);
        if (i >= 0) { draft.prods.splice(i, 1); el.classList.remove('on'); }
        else { draft.prods.push(pid); el.classList.add('on'); }
        renderSamples();
        break;
      }
      case 'plan-toggle': {
        var row = el.closest('.plan-row') || el;
        row.classList.toggle('on');
        var on = row.classList.contains('on');
        var pill = row.querySelector('.pill');
        if (pill) { pill.className = 'pill' + (on ? ' ok' : ''); pill.textContent = on ? '✓ مختار' : '＋'; }
        updatePlanCount();
        break;
      }
      case 'plan-save': savePlanAction(user, false); break;
      case 'plan-submit': {
        var n = document.querySelectorAll('.plan-row.on').length;
        if (!n) { UI.toast('اختار حساب واحد على الأقل'); break; }
        var min = S.db.settings.minDailyVisits || 6;
        if (n < min) {
          UI.openSheet('الخطة أقل من الحد اليومي', '<p class="small">اخترت ' + n + ' زيارة والحد اليومي ' + min + '. تبعتها كده؟</p>' +
            '<div class="row" style="gap:6px;margin-top:12px"><button class="btn primary" data-action="plan-submit-force">أيوه، ابعتها</button>' +
            '<button class="btn ghost" data-action="close-sheet">رجوع</button></div>');
          break;
        }
        savePlanAction(user, true);
        break;
      }
      case 'plan-submit-force': UI.closeSheet(); savePlanAction(user, true); break;
      case 'save-visit': saveVisit(user); break;
      case 'approve-visit': approveVisit(user, id); break;
      case 'reject-visit': rejectSheet(id); break;
      case 'bulk-approve': bulkApprove(user); break;
      case 'visit-sheet': RC.sheets.visit(id); break;
      case 'account-sheet': RC.sheets.account(id); break;
      case 'exc-sheet': RC.sheets.exc(id); break;
      case 'open-rep': go('#/rep/' + id); break;
      case 'edit-user': RC.sheets.user(id || null); break;
      case 'save-user': saveUser(user, id); break;
      case 'edit-targets': RC.sheets.targets(id); break;
      case 'save-targets': saveTargets(user, id); break;
      case 'save-settings': saveSettings(); break;
      case 'reset-demo':
        UI.openSheet('إعادة تعيين البيانات', '<p class="small">ده هيمسح أي زيارات سجلتها ويرجّع البيانات التجريبية. متأكد؟</p>' +
          '<div class="row" style="gap:6px;margin-top:12px"><button class="btn danger" data-action="confirm-reset">نعم، إعادة تعيين</button>' +
          '<button class="btn ghost" data-action="close-sheet">رجوع</button></div>');
        break;
      case 'confirm-reset': S.reset(); RC.visitDraft.clearActive(); UI.closeSheet(); UI.toast('تمت إعادة التعيين'); go('#/team'); render(); break;
      case 'export-visits': exportVisits(user); break;
      case 'export-accounts': exportAccounts(user); break;
      case 'export-team': exportTeam(user); break;
      case 'export-exceptions': exportExceptions(user); break;
      case 'export-report': exportReport(user, el.getAttribute('data-tab')); break;
      case 'export-rep': exportRep(id); break;
    }
  });

  /* ---------- خطة اليوم ---------- */
  function updatePlanCount() {
    var el = document.getElementById('plan-count');
    if (el) el.textContent = document.querySelectorAll('.plan-row.on').length + ' مختار';
  }

  function savePlanAction(user, submit) {
    var q = new URLSearchParams(location.hash.split('?')[1] || '');
    var date = q.get('date') || U.ymd(new Date());
    var sel = [].slice.call(document.querySelectorAll('.plan-row.on')).map(function (r) { return r.getAttribute('data-id'); });
    var goalEl = document.getElementById('plan-goal');
    var goal = ((goalEl && goalEl.value) || '').trim() || 'زيارة دورية';
    if (submit && !sel.length) { UI.toast('اختار حساب واحد على الأقل'); return; }
    if (!(global.Cloud && Cloud.enabled())) { UI.toast('الكتابة على السيرفر مش مفعّلة في النسخة دي'); return; }
    var entries = sel.map(function (id) { return { accountId: id, goal: goal }; });
    var btns = document.querySelectorAll('[data-action="plan-save"],[data-action="plan-submit"]');
    btns.forEach(function (b) { b.disabled = true; });
    Cloud.savePlan(user.id, date, entries, submit, goal).then(function () {
      return Cloud.hydrate().then(function (db) {
        S.replaceDb(db);
        render();
        UI.toast(submit ? 'تم إرسال الخطة للمدير' : 'تم حفظ المسودة');
      });
    }).catch(function (e) {
      btns.forEach(function (b) { b.disabled = false; });
      UI.toast('تعذّر الحفظ — ' + String((e && e.message) || e).slice(0, 70));
      console.warn('plan save failed', e);
    });
  }

  /* ---------- السحابة ---------- */
  function cloudBoot() {
    Cloud.init()
      .then(function () { return Cloud.session(); })
      .then(function (sess) {
        if (!sess) { cloudReady = false; render(); return; }
        return Cloud.hydrate().then(function (db) {
          S.replaceDb(db);
          S.login(sess.user.id);
          cloudReady = true;
          var me = db.users.filter(function (u) { return u.id === sess.user.id; })[0];
          needPassword = !!(me && me.mustChangePassword);
          render();
        });
      })
      .catch(function (e) { cloudErr = e.message || String(e); cloudReady = false; render(); });
  }

  function cloudPush(promise, okMsg, failMsg) {
    if (!Cloud.enabled()) return;
    promise.then(function () { if (okMsg) UI.toast(okMsg); })
      .catch(function (e) {
        UI.toast((failMsg || 'اتحفظ محليًا') + ' — ' + (e && e.message ? e.message.slice(0, 60) : 'خطأ في الإرسال'));
        console.warn('cloud write failed', e);
      });
  }

  /* ---------- الزيارة ---------- */
  function startVisit(user, accId, planId) {
    var acc = M.account(accId);
    var btn = document.querySelector('[data-action="start-visit"]');
    if (btn) { btn.disabled = true; btn.textContent = 'جاري تحديد الموقع…'; }
    UI.geo().then(function (g) {
      var geoOk = g.ok, lat, lng, accuracy = 0;
      if (geoOk) { lat = g.lat; lng = g.lng; accuracy = g.accuracy; }
      else {
        lat = acc.lat + (Math.random() - 0.5) * 0.0004;
        lng = acc.lng + (Math.random() - 0.5) * 0.0004;
        accuracy = 0;
      }
      var dist = U.distM(lat, lng, acc.lat, acc.lng);
      RC.visitDraft.setActive({
        repId: user.id, accountId: acc.id, planId: planId || null, physicianId: draft.doc || null,
        startAt: new Date().toISOString(), lat: +lat.toFixed(5), lng: +lng.toFixed(5),
        accuracy: accuracy, geoOk: geoOk, distance: dist, inRange: dist <= S.db.settings.geofence
      });
      draft.prods = []; draft.samples = {};
      if (!geoOk) UI.toast('تم البدء بموقع تقريبي (' + g.reason + ')');
      render();
    });
  }

  function renderSamples() {
    var box = document.getElementById('sample-box');
    if (!box) return;
    if (!draft.prods.length) { box.innerHTML = 'اختار منتج أولًا'; return; }
    box.innerHTML = draft.prods.map(function (p) {
      var pr = M.product(p);
      return '<div class="row" style="gap:8px;margin:4px 0"><span class="small" style="flex:1">' + UI.esc(pr.name) + '</span>' +
        '<input class="input" style="width:80px;padding:6px 8px" type="number" min="0" max="20" value="' + (draft.samples[p] || 0) + '" data-sample="' + p + '"></div>';
    }).join('');
  }

  function saveVisit(user) {
    var act = RC.visitDraft.activeVisit();
    if (!act) return UI.toast('لا توجد زيارة جارية');
    var notes = (document.getElementById('visit-notes') || {}).value || '';
    var goal = (document.getElementById('visit-goal') || {}).value || '';
    document.querySelectorAll('[data-sample]').forEach(function (inp) {
      draft.samples[inp.getAttribute('data-sample')] = +inp.value || 0;
    });
    var acc = M.account(act.accountId);
    var endAt = new Date().toISOString();
    var v = {
      id: (global.Cloud && Cloud.enabled() && crypto.randomUUID) ? crypto.randomUUID() : 'v-' + Date.now().toString(36),
      repId: user.id, accountId: act.accountId, physicianId: act.physicianId || null,
      planId: act.planId || null, date: U.ymd(new Date()),
      startAt: act.startAt, endAt: endAt,
      lat: act.lat, lng: act.lng, accuracy: act.accuracy, distance: act.distance, inRange: act.inRange,
      visitType: 'single', productIds: draft.prods.slice(), samples: draft.samples,
      notes: notes, nextGoal: goal, status: 'pending',
      approvedBy: null, approvedAt: null, rejectReason: null,
      fakeApp: null, fakeScore: 0, source: 'mobile', synced: navigator.onLine, queued: !navigator.onLine, createdAt: act.startAt,
      geoFallback: !act.geoOk
    };
    S.db.visits.push(v);
    var pe = act.planId ? S.db.plan.filter(function (p) { return p.id === act.planId; })[0] : null;
    if (pe) pe.status = 'done';
    S.log(user.id, 'تسجيل زيارة', 'زيارة', v.id, acc.name + ' — ' + U.hhmm(v.startAt));
    S.save();
    if (global.Cloud && Cloud.enabled()) {
      v.clientId = (crypto.randomUUID ? crypto.randomUUID() : v.id);
      cloudPush(Cloud.pushVisit(v), null, 'الزيارة محفوظة على الجهاز');
      Cloud.markPlanDone(v.planId);
      Cloud.logAudit('تسجيل زيارة', 'زيارة', v.id, acc.name);
    }
    RC.visitDraft.clearActive();
    draft = { prods: [], samples: {}, doc: null };
    UI.toast(navigator.onLine ? 'تم حفظ الزيارة — في انتظار موافقة المدير' : 'النت مقطوع — الزيارة محفوظة على الجهاز وهتترفع أول ما يرجع');
    go('#/visits');
    render();
  }

  /* ---------- الموافقات ---------- */
  function approveVisit(user, id) {
    var v = S.db.visits.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    v.status = 'approved'; v.approvedBy = user.id; v.approvedAt = new Date().toISOString();
    S.log(user.id, 'اعتماد زيارة', 'زيارة', v.id, (M.account(v.accountId) || {}).name || '');
    S.save(); UI.closeSheet(); UI.toast('تم اعتماد الزيارة'); render();
    if (global.Cloud && Cloud.enabled()) {
      cloudPush(Cloud.reviewVisit(v.id, 'approved', null, user.id));
      Cloud.logAudit('اعتماد زيارة', 'زيارة', v.id, (M.account(v.accountId) || {}).name || '');
    }
  }

  function rejectSheet(id) {
    var v = S.db.visits.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    UI.openSheet('رفض زيارة — ' + ((M.account(v.accountId) || {}).name || ''),
      '<div class="field"><label>سبب الرفض (إلزامي)</label><select class="input" id="rej-reason">' +
      S.db.rejectReasons.map(function (r) { return '<option>' + UI.esc(r) + '</option>'; }).join('') +
      '<option>أخرى</option></select></div>' +
      '<div class="field"><label>ملاحظة للمندوب</label><textarea class="input" id="rej-note" placeholder="اشرح للمندوب المطلوب"></textarea></div>' +
      '<button class="btn danger wide" data-action="confirm-reject" data-id="' + id + '">تأكيد الرفض</button>');
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action="confirm-reject"]');
    if (!el) return;
    var user = M.user(S.session().userId);
    var id = el.getAttribute('data-id');
    var v = S.db.visits.filter(function (x) { return x.id === id; })[0];
    var reason = (document.getElementById('rej-reason') || {}).value;
    var note = (document.getElementById('rej-note') || {}).value;
    v.status = 'rejected'; v.rejectReason = reason + (note ? ' — ' + note : '');
    v.approvedBy = user.id; v.approvedAt = new Date().toISOString();
    S.log(user.id, 'رفض زيارة', 'زيارة', v.id, reason);
    S.save(); UI.closeSheet(); UI.toast('تم رفض الزيارة'); render();
    if (global.Cloud && Cloud.enabled()) {
      cloudPush(Cloud.reviewVisit(v.id, 'rejected', reason, user.id));
      Cloud.logAudit('رفض زيارة', 'زيارة', v.id, reason);
    }
  });

  function bulkApprove(user) {
    var pend = M.pending(M.subtree(user.id));
    UI.openSheet('اعتماد جماعي', '<div class="note">هتعتمد <b>' + pend.length + '</b> زيارة مرة واحدة. الخطوة دي مسجلة في سجل التدقيق باسمك.</div>' +
      '<div class="field" style="margin-top:10px"><label>اكتب عدد الزيارات للتأكيد</label><input class="input" id="bulk-n" type="number" placeholder="' + pend.length + '"></div>' +
      '<button class="btn ok wide" data-action="confirm-bulk" data-n="' + pend.length + '">تأكيد الاعتماد</button>');
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action="confirm-bulk"]');
    if (!el) return;
    var user = M.user(S.session().userId);
    var want = +((document.getElementById('bulk-n') || {}).value || -1);
    var pend = M.pending(M.subtree(user.id));
    if (want !== pend.length) return UI.toast('العدد غير مطابق — اكتب ' + pend.length);
    pend.forEach(function (v) { v.status = 'approved'; v.approvedBy = user.id; v.approvedAt = new Date().toISOString(); });
    S.log(user.id, 'اعتماد جماعي', 'زيارة', '', pend.length + ' زيارة');
    S.save(); UI.closeSheet(); UI.toast('تم اعتماد ' + pend.length + ' زيارة'); render();
    if (global.Cloud && Cloud.enabled()) {
      pend.forEach(function (v) { Cloud.reviewVisit(v.id, 'approved', null, user.id); });
      Cloud.logAudit('اعتماد جماعي', 'زيارة', '', pend.length + ' زيارة');
    }
  });

  /* ---------- المستخدمون والأهداف ---------- */
  function saveUser(admin, id) {
    var name = (document.getElementById('u-name') || {}).value;
    if (!name) return UI.toast('اكتب الاسم');
    var role = (document.getElementById('u-role') || {}).value;
    var mgr = (document.getElementById('u-mgr') || {}).value || null;
    var area = (document.getElementById('u-area') || {}).value;
    var phone = (document.getElementById('u-phone') || {}).value;
    var lines = [];
    document.querySelectorAll('.line-chk').forEach(function (c) { if (c.checked) lines.push(c.value); });
    if (id) {
      var u = M.user(id);
      u.name = name; u.role = role; u.managerId = mgr; u.areaId = area; u.phone = phone; u.lineIds = lines;
    } else {
      S.db.users.push({
        id: 'u' + (S.db.users.length + 1), name: name, role: role, managerId: mgr, areaId: area,
        lineIds: lines, phone: phone, active: true, joinedAt: U.ymd(new Date()), email: 'user' + (S.db.users.length + 1) + '@avento.example'
      });
    }
    S.log(admin.id, id ? 'تعديل مستخدم' : 'إضافة مستخدم', 'مستخدم', id || '', name);
    S.save(); UI.closeSheet(); UI.toast('تم الحفظ'); render();
    if (global.Cloud && Cloud.enabled()) {
      var saved = S.db.users.filter(function (x) { return x.name === name; })[0];
      if (saved) cloudPush(Cloud.upsertUser(saved));
    }
  }

  function saveTargets(admin, repId) {
    document.querySelectorAll('[data-t]').forEach(function (inp) {
      var t = S.db.targets.filter(function (x) { return x.id === inp.getAttribute('data-t'); })[0];
      if (t) t[inp.getAttribute('data-f')] = +inp.value || 0;
    });
    S.log(admin.id, 'تعديل أهداف', 'هدف', repId, '');
    S.save(); UI.closeSheet(); UI.toast('تم حفظ الأهداف'); render();
    if (global.Cloud && Cloud.enabled()) {
      cloudPush(Cloud.saveTargets(repId, S.db.targets.filter(function (t) { return t.repId === repId && t.cycleId === S.db.cycle.id; })));
    }
  }

  function saveSettings() {
    S.db.settings.geofence = +document.getElementById('set-geo').value || 200;
    S.db.settings.minDailyVisits = +document.getElementById('set-min').value || 6;
    S.db.settings.lateStart = document.getElementById('set-late').value || '11:00';
    S.save(); UI.toast('تم حفظ الإعدادات'); render();
    if (global.Cloud && Cloud.enabled()) cloudPush(Cloud.saveSettings(S.db.settings));
  }

  /* ---------- التصدير ---------- */
  function exportVisits(user) {
    var scope = user.role === 'rep' ? [user.id] : M.subtree(user.id);
    var rows = M.visitsIn(scope, '2000-01-01', '2100-01-01').sort(function (a, b) { return a.startAt < b.startAt ? 1 : -1; })
      .map(function (v) {
        return [U.fmtDate(v.startAt), U.hhmm(v.startAt), U.hhmm(v.endAt), U.minutesBetween(v.startAt, v.endAt),
          (M.user(v.repId) || {}).name, (M.account(v.accountId) || {}).name, (M.account(v.accountId) || {}).type,
          v.status === 'approved' ? 'معتمدة' : v.status === 'pending' ? 'معلقة' : 'مرفوضة',
          v.inRange ? 'داخل النطاق' : 'خارج النطاق', v.distance + ' م', v.accuracy + ' م',
          (v.productIds || []).map(function (p) { return (M.product(p) || {}).name; }).join(' / '),
          v.notes || '', v.nextGoal || '', v.fakeApp || ''];
      });
    UI.exportCsv('visits-' + U.ymd(new Date()), ['التاريخ', 'البداية', 'النهاية', 'المدة (د)', 'المندوب', 'الحساب', 'النوع', 'الحالة', 'النطاق', 'المسافة', 'دقة GPS', 'المنتجات', 'ملاحظة', 'هدف قادم', 'تطبيق مزيّف'], rows);
    UI.toast('تم تصدير ' + rows.length + ' زيارة');
  }

  function exportAccounts(user) {
    var scope = user.role === 'rep' ? [user.id] : M.repsUnder(user.id).map(function (r) { return r.id; });
    var rows = S.db.accounts.filter(function (a) { return a.ownerIds.some(function (o) { return scope.indexOf(o) >= 0; }); })
      .map(function (a) {
        var n = S.db.visits.filter(function (v) { return v.accountId === a.id && v.date >= S.db.cycle.start; }).length;
        return [a.name, a.type, a.class, (M.area(a.areaId) || {}).name, a.address,
          (M.user(a.ownerIds[0]) || {}).name, a.lineIds.map(function (l) { return M.line(l).name; }).join(' / '),
          n, a.freq[a.lineIds[0]] || 1, a.lat, a.lng, a.active ? 'نشط' : 'موقوف'];
      });
    UI.exportCsv('accounts-' + U.ymd(new Date()), ['الحساب', 'النوع', 'الفئة', 'المنطقة', 'العنوان', 'المندوب', 'الخطوط', 'زيارات الدورة', 'المستحق', 'Lat', 'Lng', 'الحالة'], rows);
    UI.toast('تم تصدير ' + rows.length + ' حساب');
  }

  function exportTeam(user) {
    var reps = M.repsUnder(user.id);
    var date = new URLSearchParams(location.hash.split('?')[1] || '').get('date') || U.ymd(new Date());
    var rows = M.teamSummary(reps.map(function (r) { return r.id; }), date).map(function (x) {
      return [x.rep.name, RC.ROLES[x.rep.role].label, (M.area(x.rep.areaId) || {}).name, x.plan, x.done, x.pending, x.online.label, x.activity ? x.activity.type : ''];
    });
    UI.exportCsv('team-' + date, ['المندوب', 'الدور', 'المنطقة', 'خطة', 'تم', 'معلّق', 'آخر نشاط', 'نشاط اليوم'], rows);
    UI.toast('تم التصدير');
  }

  function exportExceptions(user) {
    var reps = M.repsUnder(user.id).map(function (r) { return r.id; });
    var date = new URLSearchParams(location.hash.split('?')[1] || '').get('date') || S.db.demoThrough;
    var rows = M.exceptions(reps, date).map(function (e) {
      return [e.title, e.severity === 'high' ? 'عالي' : e.severity === 'med' ? 'متوسط' : 'منخفض',
        e.rep.name, e.account ? e.account.name : '', e.detail, e.when, date];
    });
    UI.exportCsv('exceptions-' + date, ['النوع', 'الخطورة', 'المندوب', 'الحساب', 'التفاصيل', 'الوقت', 'التاريخ'], rows);
    UI.toast('تم تصدير ' + rows.length + ' استثناء');
  }

  function exportReport(user, tab) {
    var reps = M.repsUnder(user.id);
    var rows = [], headers = [];
    if (tab === 'sales') {
      headers = ['المندوب', 'المبيعات', 'الهدف', 'النسبة'];
      rows = reps.map(function (r) { var s = M.salesVsTarget(r.id, S.db.cycle.id); return [r.name, s.sold, s.target, s.pct + '%']; });
    } else if (tab === 'adherence') {
      headers = ['المندوب', 'تم', 'مخطط', 'النسبة'];
      rows = reps.map(function (r) { var a = M.adherence(r.id); return [r.name, a.done, a.total, a.pct + '%']; });
    } else if (tab === 'daily') {
      headers = ['اليوم', 'زيارات'];
      for (var i = 13; i >= 0; i--) {
        var d = U.addDays(new Date(), -i), key = U.ymd(d);
        rows.push([key, M.visitsIn(reps.map(function (r) { return r.id; }), key, key).length]);
      }
    } else {
      headers = ['المندوب', 'حسابات', 'مغطّى', 'مستحق', 'النسبة'];
      rows = reps.map(function (r) { var c = M.coverage(r.id); return [r.name, c.accounts, c.coveredAccounts, c.dueAccounts, c.pct + '%']; });
    }
    UI.exportCsv('report-' + tab + '-' + U.ymd(new Date()), headers, rows);
    UI.toast('تم التصدير');
  }

  function exportRep(id) {
    var rep = M.user(id), cov = M.coverage(id), adh = M.adherence(id), st = M.salesVsTarget(id, S.db.cycle.id);
    var rows = M.visitsOf(id).map(function (v) {
      return [U.fmtDate(v.startAt), U.hhmm(v.startAt), U.hhmm(v.endAt), (M.account(v.accountId) || {}).name, v.status, v.distance, v.accuracy];
    });
    rows.unshift(['ملخص', 'تغطية ' + cov.pct + '%', 'التزام ' + adh.pct + '%', 'مبيعات ' + st.sold + ' من ' + st.target, '', '', '']);
    UI.exportCsv('rep-' + rep.name.replace(/\s/g, '-'), ['التاريخ', 'البداية', 'النهاية', 'الحساب', 'الحالة', 'المسافة', 'الدقة'], rows);
    UI.toast('تم التصدير');
  }

  /* ---------- تثبيت التطبيق (PWA) ---------- */
  var installEvent = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvent = e; });
  document.addEventListener('click', function (ev) {
    if (!ev.target.closest('[data-action="install-app"]')) return;
    if (!installEvent) { UI.toast('من قائمة المتصفح اختار «إضافة إلى الشاشة الرئيسية»'); return; }
    installEvent.prompt();
    installEvent = null;
  });

  /* ---------- أوفلاين: طابور الإرسال ---------- */
  function updateOfflineUI() {
    var b = document.getElementById('offline-banner');
    var queued = S.db.visits.filter(function (v) { return v.queued; }).length;
    if (b) {
      if (!navigator.onLine) {
        b.style.display = '';
        b.innerHTML = '<b>أوفلاين.</b> الزيارات بتتحفظ على الجهاز' + (queued ? ' — فيه ' + queued + ' زيارة في طابور الإرسال' : '') + ' وهتترفع أول ما النت يرجع.';
      } else if (queued) {
        b.style.display = '';
        b.className = 'note info no-print';
        b.innerHTML = 'فيه <b>' + queued + '</b> زيارة محفوظة محليًا — جاري رفعها…';
      } else { b.style.display = 'none'; }
    }
  }
  function flushQueue() {
    var q = S.db.visits.filter(function (v) { return v.queued; });
    if (!q.length) return;
    if (!(global.Cloud && Cloud.enabled())) {
      q.forEach(function (v) { v.queued = false; v.synced = true; });
      S.save(); return;
    }
    var ok = 0, fail = 0;
    q.forEach(function (v) {
      Cloud.pushVisit(v).then(function () {
        v.queued = false; v.synced = true; ok++; S.save();
        Cloud.markPlanDone(v.planId);
      }).catch(function () { fail++; });
    });
    setTimeout(function () {
      S.save();
      UI.toast('طابور الأوفلاين: اترفع ' + ok + ' زيارة' + (fail ? ' · فشل ' + fail : ''));
      render();
    }, 2500);
  }
  window.addEventListener('online', function () { updateOfflineUI(); setTimeout(flushQueue, 1200); });
  window.addEventListener('offline', function () { updateOfflineUI(); UI.toast('النت قطع — التطبيق شغال أوفلاين'); });

  /* ---------- تشغيل ---------- */
  var cfgMode = (global.RC_CONFIG || {}).mode;
  if (cfgMode === 'cloud' && !Cloud.enabled()) {
    app.innerHTML = '<div class="login-wrap"><div class="login"><div class="card">' +
      '<h2 style="margin-bottom:8px">الاتصال السحابي مش مضبوط</h2>' +
      '<p class="small muted" style="margin-bottom:10px">الملف <b>js/config.js</b> مضبوط على <code>cloud</code> لكن الرابط أو المفتاح العام ناقص. ' +
      'الخطوات في <b>SETUP.md</b> (خطوة 6).</p>' +
      '<button class="btn primary wide" data-action="use-local">افتح الوضع التجريبي مؤقتًا</button></div></div></div>';
    decorate();
    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-action="use-local"]')) return;
      global.RC_CONFIG.mode = 'local'; S.load(); render();
    });
  } else if (global.Cloud && Cloud.enabled()) {
    S.load();              /* كاش محلي يشتغل لو النت قطع */
    cloudBoot();
  } else {
    S.load();
    render();
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    var el = ev.target.closest && ev.target.closest('[data-action]');
    if (el && el.tagName !== 'BUTTON' && el.tagName !== 'A') { ev.preventDefault(); el.click(); }
  });
  window.addEventListener('hashchange', render);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) render(); });
  updateOfflineUI();
  global.RC.render = render;
  global.RC.updateOfflineUI = updateOfflineUI;
  global.RC.go = go;
})(window);
