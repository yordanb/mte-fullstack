/* ==========================================================================
   FUI renderer — bind data (JSON dari REST API) ke sheet A4.
   Pemakaian:
     fui.render(payload);                     // render object langsung
     fui.load('https://api.host/fui/059');    // fetch REST API
     fui.print();                             // buka dialog print / Save as PDF
   ========================================================================== */
(function (global) {
  'use strict';

  /* ---------------------------------------------------------------------
     DATA CONTOH — identik dengan referensi PDF
     Struktur ini yang diharapkan dari REST API.
     --------------------------------------------------------------------- */
  var SAMPLE = {
    company: {
      name: 'PT PAMAPERSADA NUSANTARA',
      tagline: 'MINING AND EARTHMOVING CONTRACTOR',
      logo: 'logo-pap.png'
    },
    document: {
      title: 'Follow-Up Instruction',
      unitCode: 'PAP'
    },
    report: {
      no: '059/FUI/MF420EX/KIDE/V/2026',
      date: '20 Mei 26',
      site: 'KIDE',
      page: '1 OF 1'
    },
    machine: {
      code: 'WP943',
      codeDup: 'WP943',
      model: 'MF420EX',
      serialNo: 'MF-420EXHV-603-02.20',
      lifetimeOfEngine: '21750',
      smr: '21750'
    },
    sections: {
      technicalDataAnalyst: 'Technical Data Analyst',
      dailyBreakdown: 'DAILY BREAKDOWN',
      alternativeActionFromCause: 'Alternative Action from Cause',
      actionTakenByMechanics: 'Action Taken by Mechanics'
    },
    labels: {
      unitCode: 'PAP'
    },
    technicalDataAnalyst: {
      image: '',
      text: ''
    },
    dailyBreakdown: [
      { date: '15/02/2026', cn: 'WP943', section: 'SSE', trouble: 'Service 1000 hrs',
        hmStart: '4.020', loc: 'SPL2WS', startTime: '21:30', finishTime: '00:30',
        total: '3,00', action: 'Do service 1000 hrs', mechanic: 'Mekanik', mechanic2: 'Hamdani' },
      { date: '17/02/2026', cn: 'WP943', section: 'SSE', trouble: 'Turbo membara',
        hmStart: '4.020', loc: 'ENG0000040', startTime: '23:00', finishTime: '23:30',
        total: '0,50', action: 'Replace inner air cleaner', mechanic: 'Ulya', mechanic2: 'Ilham' },
      { date: '09/04/2026', cn: 'WP943', section: 'SSE', trouble: 'IMMO Engine_Coolant_Temperature_High!',
        hmStart: '4.020', loc: 'ENG0000040', startTime: '19:03', finishTime: '20:20',
        total: '1,28', action: 'Replace element racor', mechanic: 'Misbahul', mechanic2: 'Prapto' },
      { date: '15/04/2026', cn: 'WP943', section: 'SSE', trouble: 'Service 250 hrs',
        hmStart: '4.020', loc: 'SPL2WM', startTime: '09:45', finishTime: '11:00',
        total: '1,25', action: 'Do service 250 hrs', mechanic: 'Mekanik', mechanic2: 'Yoyok' },
      { date: '23/04/2026', cn: 'WP943', section: 'SSE', trouble: 'IMMO Engine_Coolant_Temperature_High',
        hmStart: '4.020', loc: 'ENG0000040', startTime: '17:14', finishTime: '02:00',
        total: '8,77', action: 'Cleaning Radiator and cooling system', mechanic: 'Mekanik', mechanic2: 'Rahmat' },
      { date: '25/04/2026', cn: 'WP943', section: 'SSE', trouble: 'IMMO Engine_Coolant_Temperature_High',
        hmStart: '4.020', loc: 'SPL2WS', startTime: '08:48', finishTime: '15:30',
        total: '6,70', action: 'Replace 2x racor', mechanic: 'Reulas', mechanic2: 'Yoyok' },
      { date: '02/05/2026', cn: 'WP943', section: 'SSE', trouble: 'IMMO Engine_Coolant_Temperature_High',
        hmStart: '4.020', loc: 'SPL2WS', startTime: '16:32', finishTime: '21:50',
        total: '5,30', action: 'Cleaning radiator', mechanic: 'Syahlan', mechanic2: 'Rahmat' },
      { date: '06/05/2026', cn: 'WP943', section: 'SSE', trouble: 'Service 500 Hrs',
        hmStart: '21.679', loc: 'SPL2WS', startTime: '10:00', finishTime: '23:59',
        total: '13,98', action: 'Service 500 Hrs', mechanic: '', mechanic2: '' }
    ],
    followUpRows: [
      {
        cause: '1. Normal Condition',
        alternativeAction: '1. Lakukan service sesuai dengan instruksi Checklist',
        actionTaken: '1. Yes / No ( Action ) : ...'
      }
    ],
    signOff: {
      actionDate: '',
      hmUnit: '',
      mechanic: '',
      signatureUrl: ''
    }
  };

  var MAX_FOLLOWUP_ROWS = 4;

  /* ----------------------------- helpers ------------------------------- */
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function text(el, v) { if (el) el.textContent = (v === null || v === undefined) ? '' : String(v); }

  function getPath(obj, path) {
    var parts = path.split('.'), cur = obj, i;
    for (i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return '';
      cur = cur[parts[i]];
    }
    return cur === undefined ? '' : cur;
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ------------------------------ bind --------------------------------- */
  function bindScalars(data) {
    qsa('[data-bind]').forEach(function (el) {
      var v = getPath(data, el.getAttribute('data-bind'));
      if (v === null || v === undefined || typeof v === 'object') return;
      text(el, v);
    });
  }

  /* -------------------------- daily breakdown --------------------------- */
  function renderDaily(rows) {
    var body = qs('#f-daily-body');
    if (!body) return;
    rows = Array.isArray(rows) ? rows : [];
    body.innerHTML = rows.map(function (r) {
      return '<tr>' +
        '<td class="spill"><span>' + esc(r.date) + '</span></td>' +
        '<td><span>' + esc(r.cn) + '</span></td>' +
        '<td><span>' + esc(r.section) + '</span></td>' +
        '<td class="spill"><span>' + esc(r.trouble) + '</span></td>' +
        '<td><span>' + esc(r.hmStart) + '</span></td>' +
        '<td><span>' + esc(r.loc) + '</span></td>' +
        '<td><span>' + esc(r.startTime) + '</span></td>' +
        '<td><span>' + esc(r.finishTime) + '</span></td>' +
        '<td><span>' + esc(r.total) + '</span></td>' +
        '<td class="spill"><span>' + esc(r.action) + '</span></td>' +
        '<td><span>' + esc(r.mechanic) + '</span></td>' +
        '<td><span>' + esc(r.mechanic2) + '</span></td>' +
        '</tr>';
    }).join('');
  }

  /* ----------------------- technical data analyst ----------------------- */
  var OIL_COLS = [
    { key: 'labNo', label: 'Lab No', w: '46pt', cls: 'lab' },
    { key: 'sample', label: 'Sample', w: '36pt' },
    { key: 'oil', label: 'Oil Type', w: '42pt' },
    { key: 'hm', label: 'HM', w: '24pt' },
    { key: 'hmOil', label: 'HM Oil', w: '22pt' },
    { key: 'visc', label: 'VISC', w: '24.2pt', grade: 'visc' },
    { key: 'fuel', label: 'FUEL', w: '24.2pt', grade: 'fuel' },
    { key: 'soot', label: 'SOOT', w: '24.2pt', grade: 'soot' },
    { key: 'oxi', label: 'OXI', w: '24.2pt', grade: 'oxi' },
    { key: 'nitr', label: 'NITR', w: '24.2pt', grade: 'nitr' },
    { key: 'water', label: 'WTR', w: '24.2pt', grade: 'water' },
    { key: 'tbn', label: 'TBN', w: '24.2pt', grade: 'tbn' },
    { key: 'si', label: 'Si', w: '24.2pt', grade: 'si' },
    { key: 'fe', label: 'Fe', w: '24.2pt', grade: 'fe' },
    { key: 'cu', label: 'Cu', w: '24.2pt', grade: 'cu' },
    { key: 'al', label: 'Al', w: '24.2pt', grade: 'al' },
    { key: 'cr', label: 'Cr', w: '24.2pt', grade: 'cr' },
    { key: 'pb', label: 'Pb', w: '24.2pt', grade: 'pb' },
    { key: 'na', label: 'Na', w: '24.2pt', grade: 'na' },
    { key: 'condition', label: 'Cond', w: '44pt' },
  ];

  /* Tabel "10 oil terakhir per component" (mirip submenu FUI). */
  function renderOilTables(tables) {
    var box = qs('#f-analyst-oil');
    if (!box) return;
    box.innerHTML = tables.map(function (t) {
      var rows = Array.isArray(t.rows) ? t.rows : [];
      if (!rows.length) return '';
      var cols = '<colgroup>' + OIL_COLS.map(function (c) {
        return '<col style="width:' + c.w + '">';
      }).join('') + '</colgroup>';
      var head = OIL_COLS.map(function (c) {
        return '<th>' + esc(c.label) + '</th>';
      }).join('');
      var body = rows.map(function (r) {
        return '<tr>' + OIL_COLS.map(function (c) {
          if (c.key === 'condition') {
            var cond = String(r.condition || '');
            var ccls = cond && cond.toUpperCase() !== 'NORMAL' ? 'cond bad' : 'cond ok';
            return '<td class="' + ccls + '">' + esc(cond) + '</td>';
          }
          var cls = c.cls || '';
          if (c.grade) {
            var g = r.grades ? r.grades[c.grade] : null;
            if (g != null && g !== '' && g !== 'N') cls += ' bad';
          }
          return '<td class="' + cls + '">' + esc(r[c.key]) + '</td>';
        }).join('') + '</tr>';
      }).join('');
      var cond = String(t.condition || rows[0].condition || '');
      var bad = cond && cond.toUpperCase() !== 'NORMAL';
      return '<div class="oil-block">' +
        '<div class="oil-title">' +
          '<span>' + esc(t.unit) + '</span>' +
          '<span class="sub">' + rows.length + ' sample terakhir' +
            (cond ? ' &middot; <span class="badge ' + (bad ? 'bad' : 'ok') + '">' +
              esc(cond) + '</span>' : '') +
          '</span>' +
        '</div>' +
        '<table class="oil">' + cols +
          '<thead><tr>' + head + '</tr></thead>' +
          '<tbody>' + body + '</tbody>' +
        '</table>' +
      '</div>';
    }).join('');
  }

  /* Kecilkan font tabel oil sampai semua component muat di area analyst. */
  function fitOil() {
    var box = qs('#f-analyst-oil');
    if (!box) return;
    var size = 4.6, min = 2.2, guard = 0;
    box.style.setProperty('--oil-fs', size + 'pt');
    while (box.scrollHeight > box.clientHeight + 0.6 && size > min && guard < 40) {
      size -= 0.1; guard++;
      box.style.setProperty('--oil-fs', size + 'pt');
    }
  }

  function renderAnalyst(atd, tables) {
    var img = qs('#f-analyst-img'), txt = qs('#f-analyst-txt'), oil = qs('#f-analyst-oil');
    var hasTables = Array.isArray(tables) && tables.some(function (t) {
      return t && Array.isArray(t.rows) && t.rows.length > 0;
    });
    if (oil && !hasTables) oil.innerHTML = '';
    if (hasTables && oil) {
      if (img) img.hidden = true;
      if (txt) txt.hidden = true;
      renderOilTables(tables);
      fitOil();
      return;
    }
    if (!img || !txt) return;
    var hasText = atd && atd.text && String(atd.text).trim() !== '';
    if (hasText) {
      img.hidden = true;
      txt.hidden = false;
      txt.textContent = atd.text;
    } else {
      txt.hidden = true;
      if (atd && atd.image) {
        img.src = atd.image;
        img.hidden = false;
      } else {
        img.hidden = true;
      }
    }
  }

  /* --------------------------- follow-up rows --------------------------- */
  function renderFollowUp(data) {
    var body = qs('#f-followup');
    if (!body) return;
    var rows = Array.isArray(data.followUpRows) ? data.followUpRows.slice(0, MAX_FOLLOWUP_ROWS) : [];
    while (rows.length < MAX_FOLLOWUP_ROWS) rows.push({ cause: '', alternativeAction: '', actionTaken: '' });
    var html = rows.map(function (r) {
      return '<tr>' +
        '<td>' + esc(r.cause) + '</td>' +
        '<td>' + esc(r.alternativeAction) + '</td>' +
        '<td>' + esc(r.actionTaken) + '</td>' +
        '</tr>';
    }).join('');

    var so = data.signOff || {};
    var sig = '';
    if (so.signatureUrl) {
      sig = '<img src="' + esc(so.signatureUrl) + '" alt="">';
    } else if (so.mechanic) {
      sig = '<div class="who"><div class="nm">' + esc(so.mechanic) + '</div></div>';
    }

    html +=
      '<tr><td class="big" colspan="3">' +
        '<div class="signoff">' +
          '<div class="row">Action Date  : <span data-bind="signOff.actionDate"></span></div>' +
          '<div class="row">HM UNIT      : <span data-bind="signOff.hmUnit"></span></div>' +
          '<div class="row">MECHANIC   : <span data-bind="signOff.mechanic"></span></div>' +
        '</div>' +
        '<div class="sigarea">' + sig + '</div>' +
      '</td></tr>';
    body.innerHTML = html;
  }

  /* ------------------- auto-fit tabel daily breakdown ------------------- */
  function fitDaily() {
    var wrap = qs('#f-breakdown-wrap'), table = qs('#f-daily');
    if (!wrap || !table) return;
    var size = 4.0, min = 2.6;
    table.style.fontSize = size + 'pt';
    var guard = 0;
    while (table.offsetHeight > wrap.clientHeight - 4.5 && size > min && guard < 40) {
      size -= 0.1; guard++;
      table.style.fontSize = size + 'pt';
    }
  }

  /* ------------------------------ render -------------------------------- */
  function render(payload) {
    var data = payload || {};
    var merged = Object.assign({}, SAMPLE, data);
    ['company', 'document', 'report', 'machine', 'sections', 'labels', 'technicalDataAnalyst', 'signOff']
      .forEach(function (k) {
        merged[k] = Object.assign({}, SAMPLE[k], data[k] || {});
      });

    var logo = qs('#f-logo');
    if (logo && merged.company.logo) logo.src = merged.company.logo;

    bindScalars(merged);
    renderAnalyst(merged.technicalDataAnalyst, data.oilTables);
    renderDaily(data.dailyBreakdown || SAMPLE.dailyBreakdown);
    renderFollowUp(merged);
    bindScalars(merged);          // isi ulang span sign-off yang baru dibuat
    fitDaily();

    document.documentElement.setAttribute('data-rendered', '1');
    return merged;
  }

  /* -------------------------------- API --------------------------------- */
  function load(url, opts) {
    var o = opts || {};
    setStatus('memuat ' + url + ' ...');
    return fetch(url, {
      method: o.method || 'GET',
      headers: Object.assign({ 'Accept': 'application/json' }, o.headers || {}),
      body: o.body
    })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        var payload = (json && json.data) ? json.data : json;   // dukung {data:{...}} atau root
        render(payload);
        setStatus('OK · ' + url);
        return payload;
      })
      .catch(function (err) {
        setStatus('gagal: ' + err.message + ' (fallback data contoh)');
        render(SAMPLE);
        throw err;
      });
  }

  function setStatus(msg) {
    var el = qs('#status');
    if (el) el.textContent = msg;
  }

  function print() {
    global.print();
  }

  /* ------------------------------ bootstrap ----------------------------- */
  function boot() {
    var params = new URLSearchParams(global.location ? global.location.search : '');
    var api = params.get('api') || global.FUI_API_URL || '';
    // Mode embed: dipakai halaman FUI Generate di aplikasi (tanpa toolbar,
    // latar transparan, sheet menempel di pojok).
    if (params.get('embed') === '1') document.body.classList.add('embed');

    var btnPrint = qs('#btn-print');
    if (btnPrint) btnPrint.addEventListener('click', print);

    var btnLoad = qs('#btn-load'), input = qs('#api-url');
    if (input && api) input.value = api;
    if (btnLoad && input) {
      btnLoad.addEventListener('click', function () {
        if (input.value.trim()) load(input.value.trim());
      });
    }

    render(SAMPLE);
    if (api) load(api);

    if (params.get('print') === '1') {
      setTimeout(print, 350);
    }
  }

  global.fui = { render: render, load: load, print: print, sample: SAMPLE,
                 fitDaily: fitDaily, fitOil: fitOil };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
