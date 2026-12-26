/* ============================================================
   ريب كوتش — عناصر الواجهة (تخطيط، مكوّنات، تصدير، خرائط)
   ============================================================ */
(function (global) {
  'use strict';
  var U = RC.util;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) { return (n == null ? 0 : n).toLocaleString('en-US'); }
  function money(n) { return num(n) + ' ج.م'; }
  function initials(name) { return (name || '؟').trim().split(' ').slice(0, 2).map(function (w) { return w[0]; }).join(''); }

  /* ---------- شارات ---------- */
  function typeBadge(t) {
    var label = RC.ACCOUNT_TYPES[t] || t;
    var cls = t === 'AM' ? 'info' : (t === 'PH' ? 'brand' : '');
    return '<span class="pill ' + cls + '">' + esc(t) + ' · ' + esc(label) + '</span>';
  }
  function classBadge(c) {
    var cls = c === 'A+' ? 'ok' : (c === 'A' ? 'brand' : (c === 'B' ? '' : 'warn'));
    return '<span class="pill ' + cls + '">فئة ' + esc(c) + '</span>';
  }
  function statusPill(s) {
    var map = {
      approved: ['ok', 'معتمدة'], pending: ['warn', 'معلّقة'], rejected: ['bad', 'مرفوضة'],
      done: ['ok', 'تمت'], planned: ['', 'مخططة'], missed: ['bad', 'فائتة'], queued: ['warn', 'في الانتظار']
    };
    var m = map[s] || ['', s];
    return '<span class="pill ' + m[0] + '">' + m[1] + '</span>';
  }

  /* ---------- تخطيط الصفحة ---------- */
  var NAV = {
    rep: [
      { href: '#/today', ic: '▤', label: 'خطة اليوم' },
      { href: '#/visit/new', ic: '＋', label: 'تسجيل زيارة' },
      { href: '#/visits', ic: '☰', label: 'زياراتي' },
      { href: '#/accounts', ic: '⌂', label: 'حساباتي' },
      { href: '#/me', ic: '◔', label: 'حسابي' }
    ],
    sup: [
      { href: '#/team', ic: '▤', label: 'الفريق' },
      { href: '#/map', ic: '◎', label: 'أين الجميع' },
      { href: '#/exceptions', ic: '⚠', label: 'استثناءات' },
      { href: '#/approvals', ic: '✓', label: 'موافقات' },
      { href: '#/reports', ic: '◫', label: 'تقارير' }
    ],
    admin: [
      { href: '#/team', ic: '▤', label: 'الفريق' },
      { href: '#/map', ic: '◎', label: 'أين الجميع' },
      { href: '#/exceptions', ic: '⚠', label: 'استثناءات' },
      { href: '#/approvals', ic: '✓', label: 'موافقات' },
      { href: '#/more', ic: '⋯', label: 'المزيد' }
    ]
  };

  function navFor(user) {
    if (user.role === 'rep') return NAV.rep;
    if (user.role === 'supervisor') return NAV.sup;
    return NAV.admin;   /* manager / admin / viewer */
  }

  function layout(user, activeHref, content, opts) {
    opts = opts || {};
    var nav = navFor(user);
    var pendingCount = user.role === 'rep' ? 0 : RC.M.pending(RC.M.subtree(user.id)).length;
    var navHtml = nav.map(function (n) {
      var on = activeHref === n.href || (n.href !== '#/more' && activeHref.indexOf(n.href) === 0);
      var badge = (n.href === '#/approvals' && pendingCount) ? '<i style="position:absolute;top:4px;inset-inline-start:50%;margin-inline-start:6px;background:#dc2626;color:#fff;font-size:9px;border-radius:99px;padding:0 4px;font-style:normal">' + pendingCount + '</i>' : '';
      return '<a href="' + n.href + '" class="' + (on ? 'active' : '') + '"><span class="ic">' + n.ic + '</span>' + n.label + badge + '</a>';
    }).join('');

    return '' +
      '<div class="shell">' +
      '<header class="topbar no-print">' +
      '<div class="brand">ريب كوتش<small>متابعة الزيارات الميدانية</small></div>' +
      '<div class="spacer"></div>' +
      '<div class="who"><div><b>' + esc(user.name) + '</b><br><span>' + esc(RC.ROLES[user.role].label) + (user.areaId && RC.M.area(user.areaId) ? ' · ' + esc(RC.M.area(user.areaId).name) : '') + '</span></div>' +
      '<button class="avatar" data-action="menu" title="القائمة">' + esc(initials(user.name)) + '</button></div>' +
      '</header>' +
      '<main class="main" id="main"><div id="offline-banner" class="note bad no-print" style="display:none;margin-bottom:10px"></div>' + content + '</main>' +
      (user.role === 'rep' ? '<a class="visit-fab" href="#/visit/new">＋ زيارة</a>' : '') +
      '<nav class="bottomnav no-print">' + navHtml + '</nav>' +
      '</div>';
  }

  /* ---------- مكوّنات ---------- */
  function stat(k, v, d, cls) {
    return '<div class="stat ' + (cls || '') + '"><div class="k">' + esc(k) + '</div><div class="v">' + v + '</div>' + (d ? '<div class="d">' + d + '</div>' : '') + '</div>';
  }
  function ring(pct, label, sub) {
    var p = Math.max(0, Math.min(100, pct || 0));
    var r = 26, c = 2 * Math.PI * r, off = c * (1 - p / 100);
    var col = p >= 80 ? '#15803d' : (p >= 50 ? '#0f766e' : '#b45309');
    return '<div class="row" style="gap:12px"><svg class="ring" viewBox="0 0 66 66">' +
      '<circle cx="33" cy="33" r="' + r + '" fill="none" stroke="#eef2f6" stroke-width="7"/>' +
      '<circle cx="33" cy="33" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="7" stroke-linecap="round" ' +
      'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 33 33)"/>' +
      '<text x="33" y="38" text-anchor="middle">' + p + '٪</text></svg>' +
      '<div><div style="font-weight:700">' + esc(label || '') + '</div>' + (sub ? '<div class="small muted">' + sub + '</div>' : '') + '</div></div>';
  }
  function progress(v, max, cls) {
    var p = max ? Math.min(100, Math.round(v / max * 100)) : 0;
    return '<div class="bar"><i class="' + (cls || '') + '" style="width:' + p + '%"></i></div>';
  }
  function columnsChart(data, opts) {
    opts = opts || {};
    var max = Math.max.apply(null, data.map(function (d) { return d.count; }).concat([1]));
    var w = 100 / data.length;
    var bars = data.map(function (d, i) {
      var h = Math.max(2, Math.round(d.count / max * 100));
      var col = d.count === 0 ? '#e2e8f0' : (d.count >= (opts.target || 6) ? '#0f766e' : (d.count >= 3 ? '#f59e0b' : '#dc2626'));
      return '<div title="' + d.date + ': ' + d.count + '" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;height:100%">' +
        '<div style="width:70%;height:' + h + '%;background:' + col + ';border-radius:4px 4px 0 0;min-height:2px"></div>' +
        '<span style="font-size:9px;color:#94a3b8">' + (i % 2 === 0 ? d.label : '') + '</span></div>';
    }).join('');
    return '<div style="display:flex;align-items:flex-end;gap:3px;height:110px">' + bars + '</div>';
  }
  function hbar(rows) {
    return rows.map(function (r) {
      return '<div style="margin-bottom:9px">' +
        '<div class="row" style="gap:6px"><span class="small" style="flex:1">' + esc(r.label) + '</span>' +
        '<b class="small mono">' + r.value + '</b></div>' +
        '<div class="bar" style="margin-top:3px"><i class="' + (r.cls || '') + '" style="width:' + Math.min(100, r.pct) + '%"></i></div>' +
        '</div>';
    }).join('');
  }

  /* خريطة تخطيطية: تحويل lat/lng إلى إحداثيات SVG */
  function mapSvg(points, opts) {
    opts = opts || {};
    var pad = 18, W = 640, H = 380;
    points = points.filter(function (p) { return typeof p.lat === 'number' && typeof p.lng === 'number' && isFinite(p.lat) && isFinite(p.lng); });
    if (!points.length) return '<div class="empty">لا توجد إحداثيات للحسابات بعد — الخريطة محتاجة خط العرض والطول لكل حساب.</div>';
    var lats = points.map(function (p) { return p.lat; }), lngs = points.map(function (p) { return p.lng; });
    var minLat = Math.min.apply(null, lats), maxLat = Math.max.apply(null, lats);
    var minLng = Math.min.apply(null, lngs), maxLng = Math.max.apply(null, lngs);
    var dLat = Math.max(maxLat - minLat, 0.02), dLng = Math.max(maxLng - minLng, 0.02);
    function x(lng) { return pad + (1 - (lng - minLng) / dLng) * (W - pad * 2); }
    function y(lat) { return pad + (1 - (lat - minLat) / dLat) * (H - pad * 2); }
    var grid = '';
    for (var i = 1; i < 6; i++) {
      grid += '<line x1="' + (W / 6 * i) + '" y1="0" x2="' + (W / 6 * i) + '" y2="' + H + '" stroke="#dbe6e1" stroke-width="1"/>';
      grid += '<line x1="0" y1="' + (H / 6 * i) + '" x2="' + W + '" y2="' + (H / 6 * i) + '" stroke="#dbe6e1" stroke-width="1"/>';
    }
    var marks = points.map(function (p) {
      var col = p.color || '#0f766e';
      var label = p.label ? '<text x="' + x(p.lng) + '" y="' + (y(p.lat) - 11) + '" font-size="10" text-anchor="middle" fill="#0f172a" font-weight="700">' + esc(p.label) + '</text>' : '';
      if (p.kind === 'account') {
        return '<circle cx="' + x(p.lng) + '" cy="' + y(p.lat) + '" r="3.4" fill="#94a3b8"/>';
      }
      return '<circle cx="' + x(p.lng) + '" cy="' + y(p.lat) + '" r="9" fill="' + col + '" opacity=".18"/>' +
        '<circle cx="' + x(p.lng) + '" cy="' + y(p.lat) + '" r="4.6" fill="' + col + '" stroke="#fff" stroke-width="1.6"/>' + label;
    }).join('');
    return '<div class="map"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="خريطة مواقع">' +
      '<rect width="' + W + '" height="' + H + '" fill="#eef4f1"/>' + grid + marks + '</svg>' +
      '<div class="legend"><span><span class="dot ok"></span> نشط</span><span><span class="dot warn"></span> متأخر</span><span><span class="dot bad"></span> متوقف</span></div></div>';
  }

  /* ---------- تصدير ---------- */
  function exportCsv(filename, headers, rows) {
    var lines = [headers.join(',')].concat(rows.map(function (r) {
      return r.map(function (c) {
        var s = String(c == null ? '' : c).replace(/"/g, '""');
        return /[",\n]/.test(s) ? '"' + s + '"' : s;
      }).join(',');
    }));
    var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename.replace(/\.csv$/, '') + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  /* ---------- توست وشيت ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }
  function openSheet(title, html) {
    var wrap = document.getElementById('sheet');
    document.getElementById('sheet-title').textContent = title;
    document.getElementById('sheet-body').innerHTML = html;
    wrap.hidden = false;
  }
  function closeSheet() { document.getElementById('sheet').hidden = true; }

  /* ---------- الموقع ---------- */
  function geo() {
    return new Promise(function (resolve) {
      if (!navigator.geolocation) return resolve({ ok: false, reason: 'الجهاز لا يدعم تحديد الموقع' });
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve({ ok: false, reason: 'انتهت مهلة تحديد الموقع' }); } }, 12000);
      navigator.geolocation.getCurrentPosition(function (pos) {
        if (done) return; done = true; clearTimeout(timer);
        resolve({ ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy || 0) });
      }, function (err) {
        if (done) return; done = true; clearTimeout(timer);
        resolve({ ok: false, reason: err && err.code === 1 ? 'تم رفض إذن الموقع' : 'تعذّر تحديد الموقع' });
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    });
  }

  global.UI = {
    esc: esc, num: num, money: money, initials: initials,
    typeBadge: typeBadge, classBadge: classBadge, statusPill: statusPill,
    layout: layout, navFor: navFor, stat: stat, ring: ring, progress: progress,
    columnsChart: columnsChart, hbar: hbar, mapSvg: mapSvg,
    exportCsv: exportCsv, toast: toast, openSheet: openSheet, closeSheet: closeSheet, geo: geo
  };
})(window);
