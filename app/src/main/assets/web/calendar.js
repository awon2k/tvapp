/* TV2K – Apple calendar card (iOS style): month view with today and event dots,
 * and the next appointments. Reads published iCloud calendars (webcal/ICS links), read-only.
 * Understands all-day events, time zones, repeating events (daily/weekly/monthly/yearly,
 * INTERVAL, COUNT, UNTIL, BYDAY), exceptions (EXDATE) and moved occurrences (RECURRENCE-ID). */
(function () {
  'use strict';

  var $ = Z.$;
  var REFRESH_MS = 15 * 60 * 1000;
  var COLORS = ['#3B72ED', '#F18D74', '#3ba55d', '#9b7bff', '#f5a623', '#6B9BF5'];
  var MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  var WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);

  var links = Z.load('calendarLinks', DEMO ? ['demo'] : []);
  var events = [];          // [{start: Date, end: Date, allDay, title, color}]
  var timer = null;
  var lastError = '';

  // ------------------------------------------------------------ ICS parsing
  function unfold(text) { return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, ''); }
  function parseLine(line) {
    var i = line.indexOf(':');
    if (i < 0) return null;
    var head = line.slice(0, i).split(';');
    var params = {};
    head.slice(1).forEach(function (p) { var kv = p.split('='); params[kv[0].toUpperCase()] = kv[1]; });
    return { name: head[0].toUpperCase(), params: params, value: line.slice(i + 1) };
  }
  function unescapeText(v) { return v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1'); }
  /** ICS date → {date, allDay}. Floating and TZID times are taken as local time (the TVs are in Berlin). */
  function parseDate(prop) {
    var v = prop.value.trim();
    var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(v);
    if (!m) return null;
    if (!m[4]) return { date: new Date(+m[1], +m[2] - 1, +m[3]), allDay: true };
    if (m[7]) return { date: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])), allDay: false };
    return { date: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), allDay: false };
  }
  function parseIcs(text, color) {
    var lines = unfold(text).split('\n');
    var list = [], cur = null, inEvent = false;
    lines.forEach(function (raw) {
      if (raw === 'BEGIN:VEVENT') { inEvent = true; cur = { exdates: [], color: color }; return; }
      if (raw === 'END:VEVENT') { inEvent = false; if (cur.start) list.push(cur); return; }
      if (!inEvent) return;
      var p = parseLine(raw);
      if (!p) return;
      if (p.name === 'SUMMARY') cur.title = unescapeText(p.value);
      else if (p.name === 'UID') cur.uid = p.value;
      else if (p.name === 'STATUS') cur.cancelled = /CANCELLED/i.test(p.value);
      else if (p.name === 'DTSTART') { var s = parseDate(p); if (s) { cur.start = s.date; cur.allDay = s.allDay; } }
      else if (p.name === 'DTEND') { var e = parseDate(p); if (e) cur.end = e.date; }
      else if (p.name === 'DURATION') cur.duration = p.value;
      else if (p.name === 'RRULE') cur.rrule = p.value;
      else if (p.name === 'EXDATE') p.value.split(',').forEach(function (v) { var d = parseDate({ value: v }); if (d) cur.exdates.push(dayKey(d.date)); });
      else if (p.name === 'RECURRENCE-ID') { var r = parseDate(p); if (r) cur.recurrenceId = dayKey(r.date); }
    });
    return list;
  }
  function durationMs(ev) {
    if (ev.end) return ev.end - ev.start;
    var m = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(ev.duration || '');
    if (m && m[0] !== 'P') return ((+m[1] || 0) * 7 * 86400 + (+m[2] || 0) * 86400 + (+m[3] || 0) * 3600 + (+m[4] || 0) * 60) * 1000;
    return ev.allDay ? 86400000 : 3600000;
  }
  function dayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  /** All occurrences between from and to (Date). */
  function expand(list, from, to) {
    var moved = {};
    list.forEach(function (ev) { if (ev.recurrenceId && ev.uid) moved[ev.uid + '|' + ev.recurrenceId] = true; });
    var out = [];
    list.forEach(function (ev) {
      if (ev.cancelled) return;
      var dur = durationMs(ev);
      var push = function (start) {
        var end = new Date(start.getTime() + dur);
        if (end <= from || start >= to) return;
        if (ev.exdates.indexOf(dayKey(start)) >= 0) return;
        if (!ev.recurrenceId && ev.uid && moved[ev.uid + '|' + dayKey(start)]) return;
        out.push({ start: start, end: end, allDay: ev.allDay, title: ev.title || '(Ohne Titel)', color: ev.color });
      };
      if (!ev.rrule || ev.recurrenceId) return push(ev.start);
      var r = {};
      ev.rrule.split(';').forEach(function (kv) { var p = kv.split('='); r[p[0].toUpperCase()] = p[1]; });
      var freq = r.FREQ, interval = +r.INTERVAL || 1, count = +r.COUNT || 0;
      var until = r.UNTIL ? parseDate({ value: r.UNTIL }).date : null;
      var byDay = r.BYDAY ? r.BYDAY.split(',').map(function (d) { return ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(d.slice(-2)); }) : null;
      var n = 0, guard = 0;
      var d = new Date(ev.start);
      // Jump close to the window for old daily/weekly series instead of walking through years.
      if ((freq === 'DAILY' || freq === 'WEEKLY') && d < from) {
        var stepDays = (freq === 'WEEKLY' ? 7 : 1) * interval;
        var skip = Math.floor((from - d) / (stepDays * 86400000)) - 1;
        if (skip > 0) { d.setDate(d.getDate() + skip * stepDays); n += skip * (byDay && freq === 'WEEKLY' ? byDay.length : 1); }
      }
      while (guard++ < 3000) {
        if (until && d > until) break;
        if (d >= to) break;
        if (freq === 'WEEKLY' && byDay) {
          // every listed weekday of this week
          var weekStart = new Date(d); weekStart.setDate(d.getDate() - d.getDay());
          for (var k = 0; k < 7; k++) {
            var day = new Date(weekStart); day.setDate(weekStart.getDate() + k);
            day.setHours(ev.start.getHours(), ev.start.getMinutes(), ev.start.getSeconds());
            if (byDay.indexOf(day.getDay()) < 0 || day < ev.start) continue;
            if (until && day > until) break;
            n++; if (count && n > count) break;
            push(day);
          }
          if (count && n >= count) break;
          d.setDate(d.getDate() + 7 * interval);
          continue;
        }
        n++; if (count && n > count) break;
        push(new Date(d));
        if (freq === 'DAILY') d.setDate(d.getDate() + interval);
        else if (freq === 'WEEKLY') d.setDate(d.getDate() + 7 * interval);
        else if (freq === 'MONTHLY') d.setMonth(d.getMonth() + interval);
        else if (freq === 'YEARLY') d.setFullYear(d.getFullYear() + interval);
        else break;
      }
    });
    return out.sort(function (a, b) { return (a.start - b.start) || (b.allDay - a.allDay); });
  }

  // ------------------------------------------------------------ loading
  function toHttps(link) { return link.trim().replace(/^webcal:\/\//i, 'https://'); }
  function load() {
    if (!links.length) { events = []; render(); return Promise.resolve(); }
    var now = new Date();
    var from = new Date(now.getFullYear(), now.getMonth(), 1);
    var to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    var horizon = new Date(now.getTime() + 21 * 86400000);
    if (horizon > to) to = horizon;
    return Promise.all(links.map(function (link, i) {
      if (link === 'demo') return Promise.resolve(parseIcs(demoIcs(), COLORS[i % COLORS.length]));
      return Z.http('GET', toHttps(link), { 'Accept': 'text/calendar' }, null).then(function (r) {
        if (r.status >= 400 || !/BEGIN:VCALENDAR/.test(r.text || '')) throw new Error('Kalender ' + r.status);
        return parseIcs(r.text, COLORS[i % COLORS.length]);
      });
    })).then(function (lists) {
      lastError = '';
      events = expand([].concat.apply([], lists), from, to);
      render();
    }).catch(function (e) {
      lastError = e.message;
      render();
    });
  }

  // ------------------------------------------------------------ card
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var VIEWS = ['day', 'week', 'month'];
  var view = Z.load('calendarView', 'day');      // OK on the card switches day → week → month
  if (VIEWS.indexOf(view) < 0) view = 'day';
  function dayLabel(d, today) {
    var diff = Math.round((d - today) / 86400000);
    return diff <= 0 ? 'Heute' : diff === 1 ? 'Morgen' : WD[d.getDay()] + ', ' + d.getDate() + '.';
  }
  function head(title, sub, small) {
    return '<div class="cal-head"><div><div class="cal-h">' + title + '</div><div class="cal-sub">' + sub + '</div></div>' +
      (small ? '' : '<div class="cal-switch" aria-hidden="true">' + [['day', 'TAG'], ['week', 'WOCHE'], ['month', 'MONAT']].map(function (v) {
        return '<span' + (view === v[0] ? ' class="on"' : '') + '>' + v[1] + '</span>';
      }).join('') + '</div>') + '</div>';
  }
  function timeOf(e) { return e.allDay ? 'GANZ' : pad(e.start.getHours()) + ':' + pad(e.start.getMinutes()); }
  function onDay(d0) {
    var d1 = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1);
    return events.filter(function (e) { return e.start < d1 && e.end > d0; });
  }
  function render() {
    var card = $('calendarCard');
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var connected = !!links.length;
    var hint = !connected ? 'Noch nicht verbunden · ☰' : lastError && !events.length ? 'Nicht erreichbar' : '';
    var upcoming = events.filter(function (e) { return e.end > now; });
    var html;
    if (card.dataset.size === 'S') {                       // small: just the next appointment
      var n = upcoming[0];
      html = head(WD[today.getDay()] + ', ' + today.getDate() + '. ' + MONTHS[today.getMonth()].slice(0, 3) + '.', hint || (n ? '' : 'Keine Termine'), true) +
        (n ? '<div class="cal-ev next"><span class="cal-bar" style="background:' + n.color + '"></span><span class="cal-t">' + timeOf(n) + '</span>' +
          '<span class="cal-title">' + esc(n.title) + '</span><span class="cal-tag">' + dayLabel(new Date(n.start.getFullYear(), n.start.getMonth(), n.start.getDate()), today).toUpperCase() + '</span></div>' : '');
    } else if (view === 'week') {
      var rows = '', count = 0;
      for (var i = 0; i < 7; i++) {
        var d0 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
        var list = onDay(d0);
        count += list.length;
        var evs = list.length ? list.slice(0, 3).map(function (e) {
          return '<span><i style="background:' + e.color + '"></i>' + (e.allDay ? '' : '<b>' + timeOf(e) + '</b>') + esc(e.title) + '</span>';
        }).join('') + (list.length > 3 ? '<b>+' + (list.length - 3) + '</b>' : '') : '<span class="cal-none">frei</span>';
        rows += '<div class="cal-day' + (i === 0 ? ' today' : '') + (d0.getDay() === 0 || d0.getDay() === 6 ? ' weekend' : '') + '"><span class="cal-wd">' + WD[d0.getDay()].toUpperCase() + '</span>' +
          '<span class="cal-dn">' + d0.getDate() + '</span><div class="cal-evs">' + evs + '</div></div>';
      }
      html = head('Nächste 7 Tage', hint || (count ? count + (count === 1 ? ' Termin' : ' Termine') : 'Keine Termine')) + '<div class="cal-week">' + rows + '</div>';
    } else if (view === 'month') {
      var first = new Date(today.getFullYear(), today.getMonth(), 1);
      var days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
      var grid = ['M', 'D', 'M', 'D', 'F', 'S', 'S'].map(function (w) { return '<span class="cal-mw">' + w + '</span>'; }).join('');
      for (var k = 0; k < (first.getDay() + 6) % 7; k++) grid += '<span></span>';
      for (var dd = 1; dd <= days; dd++) {
        var dt = new Date(today.getFullYear(), today.getMonth(), dd);
        var cls = 'cal-md' + (dd === today.getDate() ? ' today' : dt < today ? ' past' : '') + (onDay(dt).length ? ' has' : '');
        grid += '<span class="' + cls + '">' + dd + '</span>';
      }
      var inMonth = events.filter(function (e) { return e.start.getMonth() === today.getMonth() && e.end > now; }).length;
      html = head(MONTHS[today.getMonth()], hint || (inMonth ? inMonth + ' Termine bis Monatsende' : 'Keine Termine')) + '<div class="cal-month">' + grid + '</div>';
    } else {
      var next = upcoming.slice(0, 3);
      var soon = upcoming.filter(function (e) { return e.start < new Date(today.getTime() + 2 * 86400000); }).length;
      var rowsDay = next.map(function (e, i) {
        var d = new Date(e.start.getFullYear(), e.start.getMonth(), e.start.getDate());
        var mins = Math.round((e.start - now) / 60000);
        var tag = e.start <= now ? 'JETZT' : mins < 60 ? 'IN ' + mins + ' MIN' : d.getTime() === today.getTime() && mins < 600 ? 'IN ' + Math.round(mins / 60) + ' STD' : dayLabel(d, today).toUpperCase();
        return '<div class="cal-ev' + (i === 0 ? ' next' : '') + '"><span class="cal-bar" style="background:' + e.color + '"></span>' +
          '<span class="cal-t">' + timeOf(e) + '</span><span class="cal-title">' + esc(e.title) + '</span><span class="cal-tag">' + tag + '</span></div>';
      }).join('');
      if (!rowsDay) {                                       // nothing planned: today as a big date instead of an empty box
        rowsDay = '<div class="cal-today"><span class="cal-big">' + today.getDate() + '</span><span><b>' + DAYS_LONG[today.getDay()] + '</b>' +
          '<span class="sub">' + (connected ? 'Heute und morgen frei' : 'Kalender mit ☰ verbinden') + '</span></span></div>';
      }
      html = head('Kalender', hint || (soon ? soon + (soon === 1 ? ' Termin' : ' Termine') + ' heute & morgen' : 'Heute & morgen frei')) +
        '<div class="cal-list">' + rowsDay + '</div>';
    }
    card.innerHTML = html;
    card.className = card.className.replace(/\s*\bv-\w+/g, '') + ' v-' + view;
    card.setAttribute('aria-label', 'Kalender, ' + { day: 'Tagesansicht', week: 'Wochenansicht', month: 'Monatsansicht' }[view] + ' – OK wechselt');
  }
  var DAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

  // ------------------------------------------------------------ settings & wiring
  function renderSettings() {
    $('calState').textContent = !links.length ? 'Noch kein Kalender verbunden'
      : lastError ? 'Fehler: ' + lastError
        : links.length + (links.length === 1 ? ' Kalender' : ' Kalender') + ' verbunden · ' + events.length + ' Termine in diesem Monat und den nächsten drei Wochen';
  }
  $('calLinks').value = links.filter(function (l) { return l !== 'demo'; }).join(' ');
  $('calSave').addEventListener('click', function () {
    links = $('calLinks').value.split(/\s+/).filter(function (l) { return /^(webcal|https):\/\//i.test(l); });
    Z.save('calendarLinks', links);
    $('calState').textContent = links.length ? 'Lade Kalender …' : 'Kein gültiger Link (beginnt mit webcal:// oder https://)';
    load().then(function () { renderSettings(); if (links.length && !lastError) Z.toast('Kalender verbunden'); });
  });
  $('calendarCard').addEventListener('click', function () {
    view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    Z.save('calendarView', view);
    render();
  });
  $('calendarCard').addEventListener('wresize', render);
  /** For the screensaver: the next appointment {title, when, color} or null. */
  Z.calendarNext = function () {
    var now = new Date(), n = events.filter(function (e) { return e.end > now; })[0];
    if (!n) return null;
    var d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()), days = Math.round((new Date(n.start.getFullYear(), n.start.getMonth(), n.start.getDate()) - d0) / 86400000);
    var day = n.start <= now ? 'Jetzt' : days <= 0 ? 'Heute' : days === 1 ? 'Morgen' : ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][n.start.getDay()] + ' ' + n.start.getDate() + '.';
    return { title: n.title, when: day + (n.allDay || n.start <= now ? (n.allDay ? ' · ganztägig' : '') : ' · ' + timeOf(n)), color: n.color };
  };
  Z.hooks.settings.push(renderSettings);
  var weatherOptions = Z.hooks.cardOptions.today;
  Z.hooks.cardOptions.today = function (a) {
    if (a && a.id === 'calendarCard') return [
      { label: 'Ansicht wechseln (Tag · Woche · Monat)', icon: 'calendarDays', run: function () { $('calendarCard').click(); } },
      { label: links.length ? 'Kalender aktualisieren' : 'Kalender verbinden', icon: links.length ? 'refresh' : 'calendar', run: function () { links.length ? load() : Z.openSettings('calLinks'); } },
      { label: 'Kalender-Einstellungen', icon: 'calendar', run: function () { Z.openSettings('calLinks'); } }
    ];
    return weatherOptions ? weatherOptions(a) : [];
  };
  Z.hooks.resume.push(function () {
    render();
    load();
    clearInterval(timer);
    timer = setInterval(load, REFRESH_MS);
  });
  Z.hooks.pause.push(function () { clearInterval(timer); timer = null; });

  function demoIcs() {
    var t = new Date();
    var ymd = function (d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); };
    var plus = function (n) { var d = new Date(t); d.setDate(d.getDate() + n); return ymd(d); };
    return ['BEGIN:VCALENDAR',
      'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Zahnarzt', 'DTSTART;TZID=Europe/Berlin:' + plus(0) + 'T170000', 'DTEND;TZID=Europe/Berlin:' + plus(0) + 'T180000', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:2', 'SUMMARY:Sport', 'DTSTART;TZID=Europe/Berlin:' + plus(-14) + 'T190000', 'DTEND;TZID=Europe/Berlin:' + plus(-14) + 'T203000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:3', 'SUMMARY:Geburtstag Mama', 'DTSTART;VALUE=DATE:' + plus(3), 'DTEND;VALUE=DATE:' + plus(4), 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:4', 'SUMMARY:Abendessen mit Freunden', 'DTSTART;TZID=Europe/Berlin:' + plus(1) + 'T193000', 'DURATION:PT2H', 'END:VEVENT',
      'END:VCALENDAR'].join('\r\n');
  }
})();
