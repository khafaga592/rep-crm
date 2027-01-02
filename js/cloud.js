/* ============================================================
   ريب كوتش — طبقة السحابة (Supabase)
   نفس نموذج البيانات اللي الشاشات بتقراه، فمفيش شاشة اتغيرت.
   ============================================================ */
(function (global) {
  'use strict';
  var CFG = global.RC_CONFIG || {};
  var client = null;
  var sdkLoading = null;

  function enabled() { return CFG.mode === 'cloud' && !!CFG.supabaseUrl && !!CFG.supabaseAnonKey; }

  function loadSdk() {
    if (global.supabase && global.supabase.createClient) return Promise.resolve();
    if (sdkLoading) return sdkLoading;
    sdkLoading = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
      s.onload = resolve;
      s.onerror = function () { reject(new Error('تعذّر تحميل مكتبة Supabase')); };
      document.head.appendChild(s);
    });
    return sdkLoading;
  }

  function init() {
    if (!enabled()) return Promise.resolve(false);
    return loadSdk().then(function () {
      client = global.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true }
      });
      return true;
    });
  }

  function session() { return client ? client.auth.getSession().then(function (r) { return r.data.session; }) : Promise.resolve(null); }
  function signIn(email, password) { return client.auth.signInWithPassword({ email: email, password: password }); }
  function signOut() { return client.auth.signOut(); }

  function rows(q) { return q.then(function (r) { if (r.error) throw new Error(r.error.message); return r.data || []; }); }

  /* ---------- تحميل اللقطة الكاملة ----------
     الشاشات ومحرك الحسابات بيشتغلوا على نفس شكل البيانات المحلي،
     فبنحوّل جداول Postgres لنفس الشكل مرة واحدة عند الدخول. */
  function hydrate() {
    return Promise.all([
      rows(client.from('profiles').select('*')),
      rows(client.from('profile_lines').select('*')),
      rows(client.from('areas').select('*')),
      rows(client.from('lines').select('*')),
      rows(client.from('products').select('*')),
      rows(client.from('accounts').select('*')),
      rows(client.from('account_lines').select('*')),
      rows(client.from('account_owners').select('*')),
      rows(client.from('physicians').select('*')),
      rows(client.from('cycles').select('*').order('starts_on', { ascending: false }).limit(1)),
      rows(client.from('plan_entries').select('*')),
      rows(client.from('visits').select('*').order('started_at', { ascending: false }).limit(5000)),
      rows(client.from('visit_products').select('*')),
      rows(client.from('targets').select('*')),
      rows(client.from('sales').select('*')),
      rows(client.from('activities').select('*')),
      rows(client.from('audit_log').select('*').order('at', { ascending: false }).limit(200)),
      rows(client.from('settings').select('*').limit(1)),
      rows(client.from('plan_submissions').select('*'))
    ]).then(function (r) {
      var profiles = r[0], plines = r[1], areas = r[2], lines = r[3], products = r[4];
      var accounts = r[5], alines = r[6], aowners = r[7], physicians = r[8], cycle = r[9][0];
      var plan = r[10], visits = r[11], vprods = r[12], targets = r[13], sales = r[14];
      var activities = r[15], audit = r[16], settings = r[17][0] || {};
      var subs = r[18] || [];

      var lineOf = {}; plines.forEach(function (x) { (lineOf[x.profile_id] = lineOf[x.profile_id] || []).push(x.line_id); });
      var accLines = {}; alines.forEach(function (x) { (accLines[x.account_id] = accLines[x.account_id] || []).push(x); });
      var accOwners = {}; aowners.forEach(function (x) { (accOwners[x.account_id] = accOwners[x.account_id] || []).push(x.profile_id); });
      var prodsOfVisit = {}; vprods.forEach(function (x) { (prodsOfVisit[x.visit_id] = prodsOfVisit[x.visit_id] || []).push(x); });

      var db = {
        version: 2, cloud: true, createdAt: new Date().toISOString(),
        demoThrough: (visits[0] && visits[0].visited_on) || new Date().toISOString().slice(0, 10),
        cycle: cycle ? { id: cycle.id, start: cycle.starts_on, end: cycle.ends_on, days: 0 } : { id: 'none', start: '', end: '' },
        settings: {
          geofence: settings.geofence_m || 200,
          minDailyVisits: settings.min_daily_visits || 6,
          lateStart: (settings.late_start || '11:30').slice(0, 5),
          workdays: settings.workdays || 'السبت - الخميس'
        },
        roles: RC.ROLES,
        accountTypes: RC.ACCOUNT_TYPES, classes: RC.CLASSES,
        rejectReasons: ['خارج النطاق الجغرافي', 'مدة الزيارة قصيرة جدًا', 'بيانات ناقصة', 'موقع مشتبه فيه', 'زيارة مكررة'],
        notePool: [], goalPool: [],
        areas: areas.map(function (a) { return { id: a.id, name: a.name, gov: a.governorate, lat: a.lat, lng: a.lng }; }),
        lines: lines.map(function (l) { return { id: l.id, name: l.name }; }),
        products: products.map(function (p) { return { id: p.id, lineId: p.line_id, name: p.name, ingredient: p.ingredient, pack: p.pack }; }),
        users: profiles.map(function (u) {
          return {
            id: u.id, name: u.full_name, role: u.role, managerId: u.manager_id,
            areaId: u.area_id, lineIds: lineOf[u.id] || [], phone: u.phone, email: u.email,
            active: u.active, joinedAt: u.joined_at,
            mustChangePassword: !!u.must_change_password
          };
        }),
        accounts: accounts.map(function (a) {
          var ls = accLines[a.id] || [];
          var freq = {}; ls.forEach(function (x) { freq[x.line_id] = x.freq_per_cycle; });
          return {
            id: a.id, name: a.name, type: a.type, class: a.class, areaId: a.area_id,
            address: a.address, lat: a.lat, lng: a.lng, specialities: a.specialities || [],
            lineIds: ls.map(function (x) { return x.line_id; }), freq: freq,
            ownerIds: accOwners[a.id] || [], active: a.active, notes: a.notes, code: a.external_code
          };
        }),
        physicians: physicians.map(function (p) {
          return { id: p.id, accountId: p.account_id, name: p.full_name, specialty: p.specialty, class: p.class, ladder: p.ladder, kol: p.kol, phone: p.phone };
        }),
        plan: plan.map(function (p) {
          return { id: p.id, repId: p.rep_id, date: p.plan_date, accountId: p.account_id, physicianId: p.physician_id, visitType: p.visit_type, goal: p.goal, status: p.status };
        }),
        visits: visits.map(function (v) {
          var ps = prodsOfVisit[v.id] || [];
          var samples = {}; ps.forEach(function (x) { if (x.samples) samples[x.product_id] = x.samples; });
          return {
            id: v.id, repId: v.rep_id, accountId: v.account_id, physicianId: v.physician_id,
            planId: v.plan_id, date: v.visited_on, startAt: v.started_at, endAt: v.ended_at,
            lat: v.lat, lng: v.lng, accuracy: v.accuracy_m, distance: v.distance_m, inRange: v.in_range,
            visitType: v.visit_type, productIds: ps.map(function (x) { return x.product_id; }), samples: samples,
            notes: v.notes, nextGoal: v.next_goal, status: v.status, approvedBy: v.approved_by,
            approvedAt: v.approved_at, rejectReason: v.reject_reason, fakeApp: v.fake_app,
            fakeScore: v.fake_score || 0, source: v.source, createdAt: v.created_at, queued: false, synced: true
          };
        }),
        targets: targets.map(function (t) { return { id: t.id, repId: t.rep_id, cycleId: t.cycle_id, productId: t.product_id, am: +t.am, pm: +t.pm, ph: +t.ph }; }),
        sales: sales.map(function (s) { return { id: s.id, repId: s.rep_id, cycleId: s.cycle_id, productId: s.product_id, amount: +s.amount }; }),
        activities: activities.map(function (a) { return { id: a.id, repId: a.rep_id, date: a.activity_date, type: a.kind, half: a.half_day ? 'half' : 'full' }; }),
        audit: audit.map(function (a) { return { id: String(a.id), at: a.at, userId: a.actor_id, userName: '', action: a.action, entity: a.entity, entityId: a.entity_id, detail: a.detail }; }),
        planSubmissions: subs.map(function (s) {
          return { repId: s.rep_id, date: s.plan_date, submittedAt: s.submitted_at, entryCount: s.entry_count, note: s.note };
        })
      };
      return db;
    });
  }

  /* ---------- الكتابة (write-through) ---------- */
  function pushVisit(v) {
    var row = {
      id: v.id, rep_id: v.repId, account_id: v.accountId, physician_id: v.physicianId || null,
      plan_id: v.planId || null, visited_on: v.date, started_at: v.startAt, ended_at: v.endAt,
      lat: v.lat, lng: v.lng, accuracy_m: v.accuracy, distance_m: v.distance, in_range: v.inRange,
      visit_type: v.visitType, notes: v.notes, next_goal: v.nextGoal, status: 'pending',
      source: v.source || 'mobile', client_id: v.clientId || v.id
    };
    return client.from('visits').insert(row).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      var prods = (v.productIds || []).map(function (pid) {
        return { visit_id: v.id, product_id: pid, samples: (v.samples && v.samples[pid]) || 0 };
      });
      if (!prods.length) return null;
      return client.from('visit_products').insert(prods).then(function (r2) { if (r2.error) throw new Error(r2.error.message); });
    });
  }

  function reviewVisit(id, status, reason, approverId) {
    return client.from('visits').update({
      status: status, reject_reason: reason || null, approved_by: approverId, approved_at: new Date().toISOString()
    }).eq('id', id).then(function (r) { if (r.error) throw new Error(r.error.message); });
  }

  function markPlanDone(planId) {
    if (!planId) return Promise.resolve();
    return client.from('plan_entries').update({ status: 'done' }).eq('id', planId).then(function (r) { if (r.error) throw new Error(r.error.message); });
  }

  /* ---------- خطة اليوم: كتابة بنود الخطة وتسليمها ---------- */
  function uuid() {
    if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  /* entries: [{accountId, goal}] — submit=true يسجّل وقت التسليم */
  function savePlan(repId, date, entries, submit, note) {
    entries = entries || [];
    /* كل بند خطة لازم يكون مربوط بدورة مبيعات — نختار الدورة اللي تغطي التاريخ */
    return client.from('cycles').select('*').then(function (rc) {
      if (rc.error) throw new Error(rc.error.message);
      var cyc = (rc.data || []).filter(function (c) { return c.starts_on <= date && c.ends_on >= date; })[0];
      if (!cyc) throw new Error('مفيش دورة مبيعات تغطي تاريخ ' + date + ' — كلّم الأدمن');
      return savePlanInCycle(repId, date, entries, submit, note, cyc.id);
    });
  }

  function savePlanInCycle(repId, date, entries, submit, note, cycleId) {
    return client.from('plan_entries').select('*').eq('rep_id', repId).eq('plan_date', date).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      var existing = r.data || [];
      var keep = {}; entries.forEach(function (e) { keep[e.accountId] = e; });
      var delIds = existing.filter(function (x) { return x.status === 'planned' && !keep[x.account_id]; }).map(function (x) { return x.id; });
      var locked = {}; existing.forEach(function (x) { if (x.status !== 'planned') locked[x.account_id] = true; });
      var ins = entries.filter(function (e) { return !locked[e.accountId]; }).map(function (e) {
        return {
          id: uuid(), cycle_id: cycleId, rep_id: repId, plan_date: date, account_id: e.accountId,
          visit_type: 'single', goal: (e.goal || 'زيارة دورية'), status: 'planned'
        };
      });
      var chain = Promise.resolve();
      if (delIds.length) chain = chain.then(function () {
        return client.from('plan_entries').delete().in('id', delIds).then(function (x) { if (x.error) throw new Error(x.error.message); });
      });
      if (ins.length) chain = chain.then(function () {
        return client.from('plan_entries').insert(ins).then(function (x) { if (x.error) throw new Error(x.error.message); });
      });
      return chain.then(function () {
        var row = { rep_id: repId, plan_date: date, entry_count: entries.length, note: note || null, updated_at: new Date().toISOString() };
        if (submit) row.submitted_at = new Date().toISOString();
        return client.from('plan_submissions').upsert(row, { onConflict: 'rep_id,plan_date' }).then(function (x) {
          if (x.error) throw new Error(x.error.message);
          return row.submitted_at || null;
        });
      });
    });
  }

  function upsertUser(u) {
    return client.from('profiles').upsert({
      id: u.id, full_name: u.name, role: u.role, manager_id: u.managerId || null,
      area_id: u.areaId || null, phone: u.phone, email: u.email, active: u.active !== false
    }).then(function (r) { if (r.error) throw new Error(r.error.message); });
  }

  function saveTargets(repId, rows) {
    return client.from('targets').upsert(rows.map(function (t) {
      return { id: t.id, cycle_id: t.cycleId, rep_id: repId, product_id: t.productId, am: t.am, pm: t.pm, ph: t.ph };
    })).then(function (r) { if (r.error) throw new Error(r.error.message); });
  }

  function saveSettings(s) {
    return client.from('settings').update({
      geofence_m: s.geofence, min_daily_visits: s.minDailyVisits, late_start: s.lateStart
    }).eq('id', 1).then(function (r) { if (r.error) throw new Error(r.error.message); });
  }

  function logAudit(action, entity, entityId, detail) {
    return session().then(function (s) {
      if (!s) return null;
      return client.from('audit_log').insert({
        actor_id: s.user.id, action: action, entity: entity, entity_id: String(entityId || ''), detail: detail || '', device: 'web'
      });
    });
  }

  /* ---------- تغيير كلمة السر المؤقتة ---------- */
  function changePassword(newPass) {
    /* نتأكد إن الجلسة اتحمّلت من التخزين قبل التحديث، وإلا بيرجع Auth session missing */
    return client.auth.getSession().then(function (s) {
      if (!s.data || !s.data.session) throw new Error('الجلسة انتهت — سجّل الدخول تاني');
      /* نعيد تثبيت الجلسة في العميل قبل التحديث — بعض الحالات الجلسة موجودة في التخزين وليست في الذاكرة */
      return client.auth.setSession({
        access_token: s.data.session.access_token,
        refresh_token: s.data.session.refresh_token
      });
    }).then(function (r0) {
      if (r0 && r0.error) throw new Error(r0.error.message);
      return client.auth.updateUser({ password: newPass });
    }).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return client.rpc('complete_password_change').then(function (r2) {
        if (r2.error) throw new Error(r2.error.message);
      });
    });
  }

  function passwordPage(user, err) {
    return '<div class="login-wrap"><div class="login"><div class="logo"><div class="mk">RC</div>' +
      '<div><b>ريب كوتش</b><span>خطوة إلزامية قبل الاستخدام</span></div></div>' +
      '<div class="card">' +
      (err ? '<div class="note bad" style="margin-bottom:10px">' + UI.esc(err) + '</div>' : '') +
      '<h2 style="margin-bottom:6px">غيّر كلمة السر المؤقتة</h2>' +
      '<p class="small muted" style="margin-bottom:12px">أهلًا ' + UI.esc(user ? user.name : '') + '. كلمة السر اللي استلمتها مؤقتة — لازم تغيّرها قبل ما تدخل. ' +
      'الحساب الإداري أو المدير ما يقدرش يعتمد أي زيارة قبل التغيير.</p>' +
      '<div class="field"><label>كلمة السر الجديدة</label><input class="input" id="np1" type="password" autocomplete="new-password" dir="ltr" placeholder="10 أحرف على الأقل"></div>' +
      '<div class="field"><label>تأكيد كلمة السر</label><input class="input" id="np2" type="password" autocomplete="new-password" dir="ltr"></div>' +
      '<button class="btn primary wide" data-action="save-password">حفظ ومتابعة</button>' +
      '<button class="btn ghost wide" style="margin-top:8px" data-action="logout">خروج</button>' +
      '<p class="xs muted" style="margin-top:10px">متحطّش كلمة السر المؤقتة في أي مكان بعد كده، ولا تبعتها لأي حد.</p>' +
      '</div></div></div>';
  }

  /* ---------- شاشة الدخول السحابية ---------- */
  function loginPage(err) {
    return '<div class="login-wrap"><div class="login"><div class="logo"><div class="mk">RC</div>' +
      '<div><b>ريب كوتش</b><span>الدخول بحساب الشركة</span></div></div>' +
      '<div class="card">' +
      (err ? '<div class="note bad" style="margin-bottom:10px">' + UI.esc(err) + '</div>' : '') +
      '<h2 style="margin-bottom:10px">تسجيل الدخول</h2>' +
      '<div class="field"><label>البريد الإلكتروني</label><input class="input" id="cl-email" type="email" autocomplete="username" dir="ltr"></div>' +
      '<div class="field"><label>كلمة السر</label><input class="input" id="cl-pass" type="password" autocomplete="current-password" dir="ltr"></div>' +
      '<button class="btn primary wide" data-action="cloud-login">دخول</button>' +
      '<p class="xs muted" style="margin-top:10px">الحساب بيتعمل من إدارة الشركة. لو نسيت كلمة السر اطلب رابط إعادة التعيين من المدير.</p>' +
      '</div></div></div>';
  }

  global.Cloud = {
    enabled: enabled, init: init, session: session, signIn: signIn, signOut: signOut,
    hydrate: hydrate, pushVisit: pushVisit, changePassword: changePassword, passwordPage: passwordPage, reviewVisit: reviewVisit, markPlanDone: markPlanDone,
    upsertUser: upsertUser, saveTargets: saveTargets, saveSettings: saveSettings, logAudit: logAudit, savePlan: savePlan,
    loginPage: loginPage,
    get client() { return client; }
  };
})(window);
