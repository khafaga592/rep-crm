/* ============================================================
   ريب كوتش — طبقة البيانات (بيانات تجريبية + محرك الحسابات)
   كل شيء محلي على الجهاز (localStorage). لا سيرفر.
   ============================================================ */
(function (global) {
  'use strict';

  var KEY = 'repcrm.v1';
  var SESSION_KEY = 'repcrm.session.v1';

  /* ---------- عشوائية ثابتة (نفس البيانات كل مرة) ---------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var R = rng(20261227);
  function ri(min, max) { return Math.floor(R() * (max - min + 1)) + min; }
  function pick(arr) { return arr[Math.floor(R() * arr.length)]; }
  function pickN(arr, n) {
    var c = arr.slice(), out = [];
    while (out.length < n && c.length) out.push(c.splice(Math.floor(R() * c.length), 1)[0]);
    return out;
  }
  function uid(p) { return p + '-' + Math.random().toString(36).slice(2, 8); }

  /* ---------- تواريخ ---------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function isWorking(d) { return d.getDay() !== 5; } /* الجمعة أجازة */
  function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function endOfMonth(d) { return new Date(d.getFullYear(), d.getMonth() + 1, 0); }
  function lastWorkingBefore(d) {
    var x = addDays(d, -1);
    while (!isWorking(x)) x = addDays(x, -1);
    return x;
  }
  function stamp(dateStr, minutes) {
    var d = parseYmd(dateStr);
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return d.toISOString();
  }
  function hhmm(iso) {
    var d = new Date(iso);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    var days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    return days[d.getDay()] + ' ' + d.getDate() + ' ' + months[d.getMonth()];
  }
  function fmtDateShort(iso) {
    var d = new Date(iso);
    return d.getDate() + '/' + (d.getMonth() + 1);
  }
  function minutesBetween(a, b) { return Math.round((new Date(b) - new Date(a)) / 60000); }
  function distM(a, b, c, d) {
    var Rk = 6371000, toR = Math.PI / 180;
    var dLat = (c - a) * toR, dLng = (d - b) * toR;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return Math.round(2 * Rk * Math.asin(Math.sqrt(x)));
  }

  /* ---------- مراجع ثابتة ---------- */
  var ROLES = {
    admin: { label: 'مدير عام', short: 'إدارة', level: 4 },
    manager: { label: 'مدير قطاع', short: 'قطاع', level: 3 },
    supervisor: { label: 'مدير منطقة', short: 'منطقة', level: 2 },
    rep: { label: 'مندوب', short: 'مندوب', level: 1 },
    viewer: { label: 'قراءة فقط', short: 'قراءة', level: 0 }
  };

  var AREAS = [
    { id: 'a1', name: 'العبور', gov: 'القليوبية', lat: 30.2286, lng: 31.4614 },
    { id: 'a2', name: 'الشروق', gov: 'القاهرة', lat: 30.1455, lng: 31.6290 },
    { id: 'a3', name: 'مدينة نصر', gov: 'القاهرة', lat: 30.0511, lng: 31.3656 },
    { id: 'a4', name: 'المعادي', gov: 'القاهرة', lat: 29.9602, lng: 31.2569 },
    { id: 'a5', name: 'حلوان', gov: 'القاهرة', lat: 29.8414, lng: 31.3000 },
    { id: 'a6', name: 'الجيزة', gov: 'الجيزة', lat: 30.0131, lng: 31.2089 },
    { id: 'a7', name: '6 أكتوبر', gov: 'الجيزة', lat: 29.9285, lng: 30.9188 },
    { id: 'a8', name: 'الشيخ زايد', gov: 'الجيزة', lat: 30.0130, lng: 30.9720 },
    { id: 'a9', name: 'سموحة', gov: 'الإسكندرية', lat: 31.2156, lng: 29.9552 },
    { id: 'a10', name: 'العجمي', gov: 'الإسكندرية', lat: 31.0910, lng: 29.7620 },
    { id: 'a11', name: 'طنطا', gov: 'الغربية', lat: 30.7865, lng: 31.0004 },
    { id: 'a12', name: 'المنصورة', gov: 'الدقهلية', lat: 31.0409, lng: 31.3785 },
    { id: 'a13', name: 'الزقازيق', gov: 'الشرقية', lat: 30.5877, lng: 31.5020 },
    { id: 'a14', name: 'بلبيس', gov: 'الشرقية', lat: 30.4180, lng: 31.5730 },
    { id: 'a15', name: 'العاشر من رمضان', gov: 'الشرقية', lat: 30.3000, lng: 31.7500 }
  ];

  var LINES = [
    { id: 'l1', name: 'كارديو ميتابوليك' },
    { id: 'l2', name: 'الجهاز الهضمي' },
    { id: 'l3', name: 'فيتامينات ومعادن' },
    { id: 'l4', name: 'الجلدية' },
    { id: 'l5', name: 'النساء والتوليد' },
    { id: 'l6', name: 'العظام والألم' }
  ];

  var PRODUCTS = [
    { id: 'p1', lineId: 'l3', name: 'أفينتو كالسيوم D3', ingredient: 'كالسيوم + فيتامين د٣', pack: '٣٠ قرص' },
    { id: 'p2', lineId: 'l1', name: 'أفينتو أوميجا ٣', ingredient: 'أوميجا ٣ مركزة', pack: '٣٠ كبسولة' },
    { id: 'p3', lineId: 'l2', name: 'جاسترو-إيز ٤٠', ingredient: 'إيزوميبرازول ٤٠ مجم', pack: '١٤ كبسولة' },
    { id: 'p4', lineId: 'l3', name: 'فيرو-بلس', ingredient: 'حديد + فوليك', pack: '٢٠ كبسولة' },
    { id: 'p5', lineId: 'l4', name: 'ديرما-ريبيير', ingredient: 'مرمم للجلد', pack: '٥٠ مل' },
    { id: 'p6', lineId: 'l5', name: 'فيمو-فيت', ingredient: 'فوليك + فيتامينات حمل', pack: '٣٠ قرص' },
    { id: 'p7', lineId: 'l6', name: 'أوستيو-فورت', ingredient: 'كالسيوم + ماغنسيوم', pack: '٣٠ قرص' },
    { id: 'p8', lineId: 'l1', name: 'ميتابوليك-إكس', ingredient: 'ميتفورمين + إينوسيتول', pack: '٦٠ قرص' }
  ];

  var ACCOUNT_TYPES = { PM: 'صيدلية سوق', PH: 'صيدلية مستشفى', AM: 'مستشفى / مركز' };
  var CLASSES = ['A+', 'A', 'B', 'C'];
  var CLASS_FREQ = { 'A+': 8, 'A': 6, 'B': 4, 'C': 2 }; /* زيارات مستحقة في الدورة */

  var SPECIALTIES = ['باطنة', 'أطفال', 'نساء وتوليد', 'جلدية', 'عظام', 'قلب', 'أورام', 'جراحة', 'مسالك', 'أنف وأذن', 'رمد', 'جهاز هضمي'];

  var PH_NAMES = ['النور', 'الشفاء', 'الرحمة', 'الأمانة', 'الحياة', 'السلام', 'العز', 'الهدى', 'الفتح', 'الصفا', 'المروة', 'البركة',
    'النيل', 'الأمل', 'اليقين', 'الرسالة', 'التقوى', 'الوفاء', 'الهداية', 'الصحابة', 'الإيمان', 'الخير', 'المختار', 'الأنصار',
    'الفرقان', 'الرحمن', 'الكوثر', 'الميزان', 'الأندلس', 'الواحة'];
  var HOSP_NAMES = ['النيل التخصصي', 'السلام الدولي', 'الأمل', 'الحياة', 'الشفاء', 'الرحمة', 'دار الشفاء', 'النخبة الطبي',
    'المستقبل', 'الأندلس', 'الشرق', 'المدينة', 'القلب التخصصي', 'العيون الدولي', 'الجهاز الهضمي'];

  var FIRST_M = ['محمود', 'إسلام', 'مصطفى', 'أحمد', 'كريم', 'وليد', 'هاني', 'شريف', 'عمرو', 'طارق', 'يوسف', 'خالد', 'سامح', 'أيمن', 'حسام'];
  var FIRST_F = ['ياسمين', 'نهى', 'ريم', 'مروة', 'سلمى', 'أمنية', 'فاطمة', 'داليا', 'نورهان', 'هبة', 'منال', 'شيماء', 'إيمان', 'رنا', 'سارة'];
  var FAMILY = ['فتحي', 'صابر', 'كامل', 'سمير', 'فؤاد', 'رشاد', 'عبد الله', 'عادل', 'مصطفى', 'حسين', 'سامي', 'إبراهيم', 'خالد', 'علي', 'فوزي', 'الشريف', 'النجار', 'سليمان', 'منصور', 'الغزالي'];

  var NOTE_POOL = [
    'الصيدلي طلب عينات إضافية قبل نهاية الشهر.',
    'المخزون الحالي كافي لثلاثة أسابيع، لا حاجة لطلب جديد الآن.',
    'الدكتور مهتم بمقارنة السعر مع بديل مستورد.',
    'تم توضيح الفرق بين العبوة الجديدة والقديمة.',
    'المنافس عنده عرض خصم ١٥٪ هذا الشهر.',
    'وعد بالبدء في الوصف بعد إرسال مادة علمية عن الدراسة.',
    'الصيدلية تفضل العبوة ٣٠ على ٦٠ لسرعة الدوران.',
    'تم الاتفاق على عرض المنتج في الواجهة هذا الأسبوع.',
    'طبيب جديد انضم للعيادة ويحتاج تعريف بالخط.',
    'مشكلة في السعر: الفرق ١٢ جنيه عن البديل.',
    'طلب عقد اجتماع صغير مع فريق التمثيل الطبي.',
    'المريض بيتحسن على البروتوكول الحالي، الاستمرارية مطلوبة.'
  ];
  var GOAL_POOL = [
    'تثبيت طلبية الشهر القادم',
    'إرسال دراسة الحالة الجديدة',
    'تعريف الطبيب بالعبوة الجديدة',
    'متابعة معدل الصرف بعد أسبوع',
    'الاتفاق على عرض داخل الصيدلية',
    'توقيع استمارة الانضمام للبرنامج',
    'مراجعة المخزون مع الصيدلي',
    'حضور اجتماع الفريق الطبي'
  ];
  var REJECT_REASONS = ['خارج النطاق الجغرافي', 'مدة الزيارة قصيرة جدًا', 'بيانات ناقصة', 'موقع مشتبه فيه', 'زيارة مكررة'];
  var FAKE_APPS = ['Mock GPS', 'Fake GPS Go', 'GPS Emulator', 'Location Changer'];

  /* ---------- بناء البيانات ---------- */
  function build() {
    var today = new Date();
    var cycleStart = startOfMonth(today);
    var cycleEnd = endOfMonth(today);
    var dataEnd = lastWorkingBefore(today); /* آخر يوم عمل مكتمل */

    var users = [];
    function addUser(name, role, managerId, areaId, lines, extra) {
      var u = {
        id: 'u' + (users.length + 1), name: name, role: role, managerId: managerId || null,
        areaId: areaId || null, lineIds: lines || [], phone: '010' + ri(10000000, 99999999),
        active: true, joinedAt: '2024-0' + ri(1, 9) + '-1' + ri(0, 9),
        email: 'user' + (users.length + 1) + '@avento.example'
      };
      if (extra) for (var k in extra) u[k] = extra[k];
      users.push(u);
      return u;
    }

    var ceo = addUser('أحمد فتحي', 'admin', null, 'a3', ['l1', 'l2', 'l3', 'l4', 'l5', 'l6']);
    var m1 = addUser('منى عبد الرحمن', 'manager', ceo.id, 'a3', ['l1', 'l2', 'l3']);
    var m2 = addUser('طارق سليم', 'manager', ceo.id, 'a9', ['l4', 'l5', 'l6']);

    var supNames = [['هشام فؤاد', m1.id, 'a3'], ['دينا مصطفى', m1.id, 'a7'], ['كريم عادل', m2.id, 'a9'], ['سارة يوسف', m2.id, 'a12']];
    var sups = supNames.map(function (s) { return addUser(s[0], 'supervisor', s[1], s[2], ['l1', 'l2']); });

    var repNames = ['محمود فتحي', 'إسلام صابر', 'مصطفى كامل', 'أحمد سمير', 'كريم فؤاد',
      'وليد رشاد', 'هاني عبد الله', 'شريف عادل', 'عمرو مصطفى', 'طارق حسين',
      'ياسمين سامي', 'نهى إبراهيم', 'ريم خالد', 'مروة علي', 'سلمى فؤاد',
      'أمنية حسن', 'داليا محمود', 'نورهان سعيد', 'هبة رمضان', 'محمد الشريف'];
    var repArea = ['a3', 'a4', 'a1', 'a2', 'a5', 'a6', 'a7', 'a8', 'a10', 'a11', 'a9', 'a12', 'a13', 'a14', 'a15', 'a3', 'a4', 'a6', 'a7', 'a12'];
    var reps = repNames.map(function (n, i) {
      var sup = sups[Math.floor(i / 5)];
      var u = addUser(n, 'rep', sup.id, repArea[i], i % 3 === 0 ? ['l1', 'l3'] : (i % 3 === 1 ? ['l2', 'l3'] : ['l4', 'l6']));
      return u;
    });

    /* الحسابات */
    var accounts = [];
    var perRep = [9, 8, 9, 8, 8, 8, 8, 7, 8, 7, 8, 8, 7, 8, 7, 9, 8, 8, 7, 7];
    reps.forEach(function (rep, idx) {
      var area = AREAS.filter(function (a) { return a.id === rep.areaId; })[0];
      var n = perRep[idx];
      for (var i = 0; i < n; i++) {
        var t = R() < 0.18 ? 'AM' : (R() < 0.35 ? 'PH' : 'PM');
        var cls = pick(['A+', 'A', 'A', 'B', 'B', 'C']);
        var name = t === 'AM'
          ? pick(['مستشفى ', 'مركز ', 'عيادات ']) + pick(HOSP_NAMES)
          : 'صيدلية ' + pick(PH_NAMES);
        var lines = rep.lineIds.slice();
        if (R() < 0.35) {
          var extra = pick(LINES).id;
          if (lines.indexOf(extra) < 0) lines.push(extra);
        }
        var freq = {};
        lines.forEach(function (l) { freq[l] = CLASS_FREQ[cls] + (R() < 0.25 ? 1 : 0); });
        accounts.push({
          id: 'acc' + (accounts.length + 1),
          name: name,
          type: t,
          class: cls,
          areaId: rep.areaId,
          lineIds: lines,
          freq: freq,
          address: pick(['شارع الجيش', 'شارع الجمهورية', 'شارع النصر', 'ميدان الساعة', 'شارع بورسعيد', 'شارع الهرم', 'شارع فيصل', 'الحي الأول', 'شارع ٩', 'شارع المحطة']) + ' - ' + area.name,
          lat: +(area.lat + (R() - 0.5) * 0.045).toFixed(5),
          lng: +(area.lng + (R() - 0.5) * 0.045).toFixed(5),
          ownerIds: [rep.id],
          specialities: t === 'AM' ? pickN(SPECIALTIES, ri(2, 3)) : (R() < 0.4 ? pickN(SPECIALTIES, 1) : []),
          active: true,
          notes: ''
        });
      }
    });

    /* الأطباء */
    var physicians = [];
    accounts.forEach(function (acc) {
      if (acc.type === 'AM' || (acc.type === 'PM' && R() < 0.5)) {
        var n = acc.type === 'AM' ? ri(2, 4) : 1;
        for (var i = 0; i < n; i++) {
          var fem = R() < 0.4;
          physicians.push({
            id: 'ph' + (physicians.length + 1),
            name: 'د. ' + (fem ? pick(FIRST_F) : pick(FIRST_M)) + ' ' + pick(FAMILY),
            accountId: acc.id,
            specialty: acc.specialities[i % Math.max(acc.specialities.length, 1)] || pick(SPECIALTIES),
            class: pick(['A', 'A', 'B', 'C']),
            ladder: pick(['Heavy', 'Frequent', 'Frequent', 'Light']),
            kol: R() < 0.12,
            phone: '010' + ri(10000000, 99999999)
          });
        }
      }
    });

    /* الأهداف والمبيعات */
    var targets = [], sales = [];
    reps.forEach(function (rep) {
      rep.lineIds.forEach(function (lineId) {
        PRODUCTS.filter(function (p) { return p.lineId === lineId; }).forEach(function (p) {
          var total = ri(30, 95) * 1000;
          targets.push({
            id: uid('t'), repId: rep.id, cycleId: ym(cycleStart), productId: p.id,
            am: Math.round(total * 0.28), pm: Math.round(total * 0.47), ph: Math.round(total * 0.25)
          });
          var factor = 0.55 + R() * 0.62;
          sales.push({
            id: uid('s'), repId: rep.id, productId: p.id, cycleId: ym(cycleStart),
            amount: Math.round(total * factor / 100) * 100
          });
        });
      });
    });

    /* الخطة والزيارات */
    var plan = [], visits = [], activities = [];
    var dayList = [];
    for (var d = new Date(cycleStart); d <= cycleEnd; d = addDays(d, 1)) {
      if (isWorking(d)) dayList.push(ymd(d));
    }

    reps.forEach(function (rep, ri2) {
      var mine = accounts.filter(function (a) { return a.ownerIds.indexOf(rep.id) >= 0; });
      var dayIdx = 0;
      dayList.forEach(function (date, di) {
        /* أيام نشاط غير زيارة */
        if (R() < 0.055) {
          activities.push({
            id: uid('act'), repId: rep.id, date: date,
            type: pick(['تدريب', 'إجازة', 'سفر', 'أعمال إدارية', 'اجتماع فريق']),
            half: R() < 0.5 ? 'half' : 'full'
          });
          return;
        }
        var n = Math.min(mine.length, 6 + (ri2 % 3));
        var entries = [];
        for (var i = 0; i < n; i++) {
          var acc = mine[(di * 7 + i * 3 + ri2) % mine.length];
          if (entries.some(function (e) { return e.accountId === acc.id; })) acc = mine[(di * 7 + i * 3 + ri2 + 1) % mine.length];
          var entry = {
            id: 'pl-' + rep.id + '-' + date + '-' + i,
            repId: rep.id, date: date, accountId: acc.id,
            visitType: R() < 0.12 ? 'double' : 'single',
            goal: pick(GOAL_POOL),
            status: 'planned'
          };
          plan.push(entry);
          entries.push(entry);
        }
        /* زيارة فعلية؟ */
        var past = date <= ymd(dataEnd);
        if (!past) return;
        var skipAll = R() < 0.035;
        if (skipAll) return;
        var startMin = 9 * 60 + ri(0, 70);
        entries.forEach(function (e, k) {
          if (R() < 0.09) { e.status = 'missed'; return; }
          var acc = accounts.filter(function (a) { return a.id === e.accountId; })[0];
          var dur = ri(7, 26);
          var s = startMin + k * ri(28, 52);
          if (s > 16 * 60) s = 15 * 60 + ri(0, 50);
          var startIso = stamp(date, s);
          var endIso = stamp(date, s + dur);
          var docs = physicians.filter(function (p) { return p.accountId === acc.id; });
          var doc = docs.length ? docs[ri(0, docs.length - 1)] : null;
          var prods = pickN(PRODUCTS.filter(function (p) { return rep.lineIds.indexOf(p.lineId) >= 0; }), ri(1, 2));
          var off = (R() - 0.5) * 0.004;
          var accuracy = ri(8, 46);
          var distance = Math.abs(off) * 111000;
          var inRange = distance <= 200;
          var fake = R() < 0.032;
          var status = 'approved';
          var rr = R();
          var recent = (new Date(date) >= addDays(new Date(dataEnd), -2));
          if (rr < 0.05) status = 'rejected';
          else if (recent ? rr < 0.42 : rr < 0.02) status = 'pending';
          var v = {
            id: 'v-' + rep.id + '-' + date + '-' + k,
            repId: rep.id, accountId: acc.id, physicianId: doc ? doc.id : null,
            planId: e.id, date: date,
            startAt: startIso, endAt: endIso,
            lat: +(acc.lat + off).toFixed(5), lng: +(acc.lng + off).toFixed(5),
            accuracy: accuracy, distance: Math.round(distance), inRange: inRange,
            visitType: e.visitType,
            productIds: prods.map(function (p) { return p.id; }),
            samples: prods.length ? (function () { var o = {}; o[prods[0].id] = ri(0, 4); return o; })() : {},
            notes: pick(NOTE_POOL),
            nextGoal: pick(GOAL_POOL),
            status: status,
            approvedBy: status === 'approved' ? rep.managerId : null,
            approvedAt: status === 'approved' ? new Date(new Date(endIso).getTime() + ri(40, 600) * 60000).toISOString() : null,
            rejectReason: status === 'rejected' ? pick(REJECT_REASONS) : null,
            fakeApp: fake ? pick(FAKE_APPS) : null,
            fakeScore: fake ? ri(62, 96) : 0,
            source: 'mobile', synced: true, createdAt: startIso
          };
          visits.push(v);
          e.status = 'done';
        });
      });
    });

    /* سجل التدقيق */
    var audit = [];
    visits.filter(function (v) { return v.status === 'approved'; }).slice(-40).forEach(function (v) {
      var u = users.filter(function (x) { return x.id === v.approvedBy; })[0];
      audit.push({
        id: uid('au'), at: v.approvedAt, userId: v.approvedBy,
        userName: u ? u.name : 'النظام', action: 'اعتماد زيارة', entity: 'زيارة',
        entityId: v.id, detail: 'اعتماد زيارة ' + v.date + ' - ' + (accounts.filter(function (a) { return a.id === v.accountId; })[0] || {}).name
      });
    });
    visits.filter(function (v) { return v.status === 'rejected'; }).slice(-10).forEach(function (v) {
      audit.push({
        id: uid('au'), at: v.endAt, userId: v.approvedBy || ceo.id,
        userName: 'مدير المنطقة', action: 'رفض زيارة', entity: 'زيارة',
        entityId: v.id, detail: 'سبب: ' + v.rejectReason
      });
    });

    return {
      version: 1,
      createdAt: new Date().toISOString(),
      demoThrough: ymd(dataEnd),
      cycle: { id: ym(cycleStart), start: ymd(cycleStart), end: ymd(cycleEnd), days: dayList.length },
      settings: { geofence: 200, minDailyVisits: 6, lateStart: '11:30', workdays: 'السبت - الخميس' },
      roles: ROLES, areas: AREAS, lines: LINES, products: PRODUCTS,
      accountTypes: ACCOUNT_TYPES, classes: CLASSES, specialties: SPECIALTIES,
      rejectReasons: REJECT_REASONS, notePool: NOTE_POOL, goalPool: GOAL_POOL,
      users: users, accounts: accounts, physicians: physicians,
      plan: plan, visits: visits, targets: targets, sales: sales, activities: activities, audit: audit, planSubmissions: []
    };
  }
  function ym(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }

  /* ---------- المخزن ---------- */
  var Store = {
    db: null,
    load: function () {
      try {
        var raw = localStorage.getItem(KEY);
        if (raw) { this.db = JSON.parse(raw); return this.db; }
      } catch (e) { console.warn('read failed', e); }
      this.db = build();
      this.save();
      return this.db;
    },
    save: function () {
      try { localStorage.setItem(KEY, JSON.stringify(this.db)); }
      catch (e) { console.warn('save failed', e); }
      return this.db;
    },
    reset: function () { localStorage.removeItem(KEY); this.db = build(); this.save(); return this.db; },
    replaceDb: function (db) { this.db = db; try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} return this.db; },
    session: function () { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; } },
    login: function (userId) { localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: userId, at: new Date().toISOString() })); },
    logout: function () { localStorage.removeItem(SESSION_KEY); },
    log: function (userId, action, entity, entityId, detail) {
      this.db.audit.unshift({
        id: uid('au'), at: new Date().toISOString(), userId: userId,
        userName: (this.db.users.filter(function (u) { return u.id === userId; })[0] || {}).name || '—',
        action: action, entity: entity, entityId: entityId, detail: detail || ''
      });
      if (this.db.audit.length > 300) this.db.audit.length = 300;
    }
  };

  /* ---------- محرك الحسابات ---------- */
  var M = {
    db: function () { return Store.db; },
    user: function (id) { return Store.db.users.filter(function (u) { return u.id === id; })[0]; },
    /* الحسابات المستوردة من Live Rep ممكن تكون بدون منطقة/خط، فبنرجع بديل آمن بدل ما الشاشة تقع */
    account: function (id) { return Store.db.accounts.filter(function (a) { return a.id === id; })[0] || { id: id, name: '—', type: 'PM', class: 'B', lineIds: [], freq: {}, ownerIds: [], specialities: [] }; },
    physician: function (id) { return Store.db.physicians.filter(function (p) { return p.id === id; })[0] || null; },
    area: function (id) { return Store.db.areas.filter(function (a) { return a.id === id; })[0] || { id: id, name: '—', gov: '' }; },
    line: function (id) { return Store.db.lines.filter(function (l) { return l.id === id; })[0] || { id: id, name: '—' }; },
    product: function (id) { return Store.db.products.filter(function (p) { return p.id === id; })[0] || { id: id, name: '—' }; },

    subtree: function (userId) {
      var all = Store.db.users, out = [userId];
      var add = function (pid) {
        all.filter(function (u) { return u.managerId === pid; }).forEach(function (u) {
          if (out.indexOf(u.id) < 0) { out.push(u.id); add(u.id); }
        });
      };
      add(userId);
      return out;
    },
    repsUnder: function (userId) {
      return this.subtree(userId).map(function (id) { return M.user(id); }).filter(function (u) { return u && u.role === 'rep'; });
    },
    managerOf: function (u) { return u && u.managerId ? M.user(u.managerId) : null; },
    chain: function (u) {
      var out = [], cur = u;
      while (cur && cur.managerId) { cur = M.user(cur.managerId); if (cur) out.push(cur); }
      return out;
    },

    accountsOf: function (repId) { return Store.db.accounts.filter(function (a) { return a.ownerIds.indexOf(repId) >= 0 && a.active; }); },
    visitsOf: function (repId) { return Store.db.visits.filter(function (v) { return v.repId === repId; }); },
    visitsIn: function (repIds, from, to) {
      var set = {}; repIds.forEach(function (r) { set[r] = 1; });
      return Store.db.visits.filter(function (v) { return set[v.repId] && v.date >= from && v.date <= to; });
    },
    planIn: function (repIds, from, to) {
      var set = {}; repIds.forEach(function (r) { set[r] = 1; });
      return Store.db.plan.filter(function (p) { return set[p.repId] && p.date >= from && p.date <= to; });
    },
    planOf: function (repId, date) { return Store.db.plan.filter(function (p) { return p.repId === repId && p.date === date; }); },
    planSubmission: function (repId, date) {
      return (Store.db.planSubmissions || []).filter(function (s) { return s.repId === repId && s.date === date; })[0] || null;
    },
    visitForPlan: function (planId) { return Store.db.visits.filter(function (v) { return v.planId === planId; })[0]; },
    activityOf: function (repId, date) { return Store.db.activities.filter(function (a) { return a.repId === repId && a.date === date; })[0]; },
    lastVisit: function (repId) {
      var vs = this.visitsOf(repId).sort(function (a, b) { return a.startAt < b.startAt ? 1 : -1; });
      return vs[0] || null;
    },
    todayVisits: function (repId) {
      var t = ymd(new Date());
      return this.visitsOf(repId).filter(function (v) { return v.date === t; });
    },

    /* التغطية: الحسابات المغطاة + الالتزام بعدد الزيارات المستحقة (التكرار) */
    coverage: function (repId, cycle) {
      cycle = cycle || Store.db.cycle;
      var accs = this.accountsOf(repId);
      var vs = this.visitsIn([repId], cycle.start, cycle.end).filter(function (v) { return v.status !== 'rejected'; });
      var seen = {}; vs.forEach(function (v) { seen[v.accountId] = (seen[v.accountId] || 0) + 1; });
      var covered = 0, need = 0, got = 0;
      accs.forEach(function (a) {
        var needAcc = 0;
        a.lineIds.forEach(function (l) { needAcc += (a.freq[l] || 1); });
        need += needAcc;
        var n = seen[a.id] || 0;
        if (n > 0) covered += 1;
        got += Math.min(n, needAcc);
      });
      var pct = need ? Math.round(got / need * 100) : 0;
      return {
        accounts: accs.length, dueAccounts: accs.length, coveredAccounts: covered,
        pct: pct, need: need, got: got, freqPct: pct,
        coverPct: accs.length ? Math.round(covered / accs.length * 100) : 0
      };
    },

    adherence: function (repId, cycle) {
      cycle = cycle || Store.db.cycle;
      var ps = this.planIn([repId], cycle.start, cycle.end).filter(function (p) { return p.date <= (Store.db.demoThrough || ymd(new Date())); });
      if (!ps.length) return { pct: 0, done: 0, total: 0 };
      var done = ps.filter(function (p) { return p.status === 'done'; }).length;
      return { pct: Math.round(done / ps.length * 100), done: done, total: ps.length };
    },

    visitsPerDay: function (repId, days) {
      var out = [], now = new Date();
      for (var i = days - 1; i >= 0; i--) {
        var d = addDays(now, -i), key = ymd(d);
        out.push({ date: key, label: fmtDateShort(d.toISOString()), count: this.visitsOf(repId).filter(function (v) { return v.date === key; }).length, working: isWorking(d) });
      }
      return out;
    },

    salesVsTarget: function (repId, cycleId) {
      var db = Store.db, ts = db.targets.filter(function (t) { return t.repId === repId && t.cycleId === cycleId; });
      var totalT = 0, totalS = 0, rows = [];
      ts.forEach(function (t) {
        var s = db.sales.filter(function (x) { return x.repId === repId && x.productId === t.productId && x.cycleId === cycleId; })[0];
        var target = t.am + t.pm + t.ph, sold = s ? s.amount : 0;
        totalT += target; totalS += sold;
        rows.push({ product: M.product(t.productId), target: target, sold: sold, pct: target ? Math.round(sold / target * 100) : 0, am: t.am, pm: t.pm, ph: t.ph });
      });
      return { target: totalT, sold: totalS, pct: totalT ? Math.round(totalS / totalT * 100) : 0, rows: rows };
    },

    /* ---------- الاستثناءات ---------- */
    exceptions: function (repIds, date) {
      var db = Store.db, out = [], set = {};
      repIds.forEach(function (r) { set[r] = 1; });
      var dayVisits = db.visits.filter(function (v) { return v.date === date && set[v.repId]; });
      var dayPlan = db.plan.filter(function (p) { return p.date === date && set[p.repId]; });

      dayVisits.forEach(function (v) {
        var acc = M.account(v.accountId), rep = M.user(v.repId);
        if (v.fakeApp) out.push({ type: 'fake', severity: 'high', rep: rep, account: acc, visit: v, title: 'موقع مزيّف', detail: 'تطبيق: ' + v.fakeApp + ' — درجة اشتباه ' + v.fakeScore + '٪', when: hhmm(v.startAt) });
        if (!v.inRange) out.push({ type: 'range', severity: 'med', rep: rep, account: acc, visit: v, title: 'خارج النطاق', detail: 'المسافة ' + v.distance + ' م عن الحساب (النطاق ' + db.settings.geofence + ' م)', when: hhmm(v.startAt) });
        if (minutesBetween(v.startAt, v.endAt) < 6) out.push({ type: 'short', severity: 'med', rep: rep, account: acc, visit: v, title: 'مدة قصيرة', detail: 'مدة الزيارة ' + minutesBetween(v.startAt, v.endAt) + ' دقيقة', when: hhmm(v.startAt) });
        var firstOfDay = dayVisits.filter(function (x) { return x.repId === v.repId; }).sort(function (a, b) { return a.startAt < b.startAt ? -1 : 1; })[0];
        if (firstOfDay && firstOfDay.id === v.id && hhmm(v.startAt) > db.settings.lateStart) out.push({ type: 'late', severity: 'low', rep: rep, account: acc, visit: v, title: 'أول زيارة متأخرة', detail: 'بدأ ' + hhmm(v.startAt) + ' بعد حد ' + db.settings.lateStart, when: hhmm(v.startAt) });
        if (!v.planId) out.push({ type: 'unplanned', severity: 'low', rep: rep, account: acc, visit: v, title: 'خارج الخطة', detail: 'زيارة غير مخططة', when: hhmm(v.startAt) });
        if (v.status === 'rejected') out.push({ type: 'rejected', severity: 'med', rep: rep, account: acc, visit: v, title: 'زيارة مرفوضة', detail: v.rejectReason || '', when: hhmm(v.startAt) });
      });

      /* زيارة مكررة: نفس الحساب/الطبيب نفس اليوم */
      var seen = {};
      dayVisits.forEach(function (v) {
        var k = v.repId + '|' + v.accountId + '|' + (v.physicianId || '');
        if (seen[k]) out.push({ type: 'dup', severity: 'med', rep: M.user(v.repId), account: M.account(v.accountId), visit: v, title: 'زيارة مكررة', detail: 'أكثر من زيارة لنفس الحساب في اليوم', when: hhmm(v.startAt) });
        seen[k] = 1;
      });

      /* مندوب تحت الحد اليومي أو صفر زيارة */
      repIds.forEach(function (id) {
        var u = M.user(id);
        if (!u || u.role !== 'rep') return;
        var act = M.activityOf(id, date);
        if (act) return;
        var ps = dayPlan.filter(function (p) { return p.repId === id; });
        if (!ps.length) return;
        var n = dayVisits.filter(function (v) { return v.repId === id && v.status !== 'rejected'; }).length;
        if (n === 0) out.push({ type: 'zero', severity: 'high', rep: u, account: null, visit: null, title: 'صفر زيارة', detail: 'عنده ' + ps.length + ' في الخطة ولم يسجل زيارة', when: '—' });
        else if (n < db.settings.minDailyVisits) out.push({ type: 'under', severity: 'med', rep: u, account: null, visit: null, title: 'تحت الحد اليومي', detail: n + ' زيارة مقابل حد ' + db.settings.minDailyVisits, when: '—' });
      });
      var order = { high: 0, med: 1, low: 2 };
      out.sort(function (a, b) { return order[a.severity] - order[b.severity]; });
      return out;
    },

    pending: function (repIds) {
      var set = {}; repIds.forEach(function (r) { set[r] = 1; });
      return Store.db.visits.filter(function (v) { return set[v.repId] && v.status === 'pending'; })
        .sort(function (a, b) { return a.startAt < b.startAt ? 1 : -1; });
    },

    online: function (repId) {
      var today = ymd(new Date());
      var ref = Store.db.demoThrough;
      var vsToday = M.visitsOf(repId).filter(function (v) { return v.date === today; });
      if (vsToday.length) {
        var lastT = vsToday.sort(function (a, b) { return a.endAt < b.endAt ? 1 : -1; })[0];
        var mins = Math.round((Date.now() - new Date(lastT.endAt).getTime()) / 60000);
        if (mins <= 30) return { state: 'online', label: 'نشط الآن · آخر زيارة ' + hhmm(lastT.endAt), mins: mins };
        if (mins <= 240) return { state: 'recent', label: 'آخر نشاط ' + hhmm(lastT.endAt), mins: mins };
        return { state: 'idle', label: 'آخر زيارة ' + hhmm(lastT.endAt), mins: mins };
      }
      /* لا نشاط حقيقي اليوم — نستخدم آخر يوم بيانات كمرجع للمقارنة */
      var vsRef = M.visitsOf(repId).filter(function (v) { return v.date === ref; });
      if (!vsRef.length) {
        var lv0 = M.lastVisit(repId);
        return { state: 'off', label: lv0 ? 'آخر زيارة ' + fmtDate(lv0.startAt) : 'لا يوجد نشاط', mins: null };
      }
      var last = vsRef.sort(function (a, b) { return a.endAt < b.endAt ? 1 : -1; })[0];
      var hh = new Date(last.endAt).getHours();
      var state = hh >= 14 ? 'online' : (hh >= 12 ? 'recent' : 'off');
      return { state: state, label: 'آخر زيارة ' + hhmm(last.endAt) + ' · ' + fmtDateShort(last.endAt), mins: null, ref: true };
    },

    /* تجميع للفريق */
    teamSummary: function (repIds, date) {
      return repIds.map(function (id) {
        var u = M.user(id);
        var planToday = M.planOf(id, date);
        var vs = Store.db.visits.filter(function (v) { return v.repId === id && v.date === date; });
        return {
          rep: u, plan: planToday.length, done: vs.filter(function (v) { return v.status !== 'rejected'; }).length,
          pending: vs.filter(function (v) { return v.status === 'pending'; }).length,
          online: M.online(id), last: M.lastVisit(id), activity: M.activityOf(id, date)
        };
      });
    }
  };

  global.RC = {
    Store: Store, M: M, ROLES: ROLES, ACCOUNT_TYPES: ACCOUNT_TYPES, CLASSES: CLASSES,
    util: {
      ymd: ymd, parseYmd: parseYmd, addDays: addDays, isWorking: isWorking, fmtDate: fmtDate,
      fmtDateShort: fmtDateShort, hhmm: hhmm, minutesBetween: minutesBetween, distM: distM,
      lastWorkingBefore: lastWorkingBefore, startOfMonth: startOfMonth, endOfMonth: endOfMonth, ym: ym, pad: pad
    }
  };
})(window);
