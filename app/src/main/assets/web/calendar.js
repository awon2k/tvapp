/* Zuhause – Apple calendar card (iOS style): month view with today and event dots,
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
  var view = Z.load('calendarView', 'day');      // 'day' | 'week' – OK on the card switches
  function dayLabel(d, today) {
    var diff = Math.round((d - today) / 86400000);
    return diff <= 0 ? 'Heute' : diff === 1 ? 'Morgen' : WD[d.getDay()] + ', ' + d.getDate() + '.';
  }
  function head(title, sub) {
    return '<div class="cal-head"><div><div class="cal-h">' + title + '</div><div class="cal-sub">' + sub + '</div></div>' +
      '<div class="cal-switch" aria-hidden="true"><span' + (view === 'day' ? ' class="on"' : '') + '>TAG</span>' +
      '<span' + (view === 'week' ? ' class="on"' : '') + '>WOCHE</span></div></div>';
  }
  function render() {
    var card = $('calendarCard');
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var html;
    if (!links.length) {
      html = '<div class="cal-head"><div><div class="cal-h">Kalender</div><div class="cal-sub">Apple-Kalender</div></div><span class="circ">' + icon('calendar') + '</span></div>' +
        '<div class="cal-empty"><div class="cal-empty-title">Kalender verbinden</div><div class="sub">OK drücken und den Abo-Link einfügen</div></div>';
    } else if (lastError && !events.length) {
      html = '<div class="cal-head"><div><div class="cal-h">Kalender</div><div class="cal-sub">nicht erreichbar</div></div><span class="circ coral">' + icon('calendar') + '</span></div>' +
        '<div class="cal-empty"><div class="sub">' + esc(lastError) + '</div></div>';
    } else if (view === 'week') {
      var rows = '', end = new Date(today.getTime() + 7 * 86400000), count = 0;
      for (var i = 0; i < 7; i++) {
        var d0 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
        var d1 = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i + 1);
        var dayEvents = events.filter(function (e) { return e.start < d1 && e.end > d0; });
        count += dayEvents.length;
        var evs = dayEvents.length ? dayEvents.slice(0, 3).map(function (e) {
          return '<span><i style="background:' + e.color + '"></i>' + (e.allDay ? '' : '<b>' + pad(e.start.getHours()) + ':' + pad(e.start.getMinutes()) + '</b>') + esc(e.title) + '</span>';
        }).join('') + (dayEvents.length > 3 ? '<b>+' + (dayEvents.length - 3) + '</b>' : '') : '<span class="cal-none">–</span>';
        rows += '<div class="cal-day' + (i === 0 ? ' today' : '') + '"><span class="cal-wd">' + WD[d0.getDay()].toUpperCase() + '</span>' +
          '<span class="cal-dn">' + d0.getDate() + '</span><div class="cal-evs">' + evs + '</div></div>';
      }
      var last = new Date(end.getTime() - 86400000);
      html = head('Nächste 7 Tage', count + (count === 1 ? ' Termin' : ' Termine') + ' · bis ' + last.getDate() + '. ' + MONTHS[last.getMonth()].slice(0, 3) + '.') +
        '<div class="cal-week">' + rows + '</div>';
    } else {
      var upcoming = events.filter(function (e) { return e.end > now; }).slice(0, 3);
      var soon = events.filter(function (e) { return e.end > now && e.start < new Date(today.getTime() + 2 * 86400000); }).length;
      var list = upcoming.map(function (e, i) {
        var d = new Date(e.start.getFullYear(), e.start.getMonth(), e.start.getDate());
        var mins = Math.round((e.start - now) / 60000);
        var tag = e.start <= now ? 'JETZT' : mins < 60 ? 'IN ' + mins + ' MIN' : d.getTime() === today.getTime() && mins < 600 ? 'IN ' + Math.round(mins / 60) + ' STD' : dayLabel(d, today).toUpperCase();
        return '<div class="cal-ev' + (i === 0 ? ' next' : '') + '"><span class="cal-bar" style="background:' + e.color + '"></span>' +
          '<span class="cal-t">' + (e.allDay ? 'GANZ' : pad(e.start.getHours()) + ':' + pad(e.start.getMinutes())) + '</span>' +
          '<span class="cal-title">' + esc(e.title) + '</span><span class="cal-tag">' + tag + '</span></div>';
      }).join('');
      html = head('Kalender', soon ? soon + (soon === 1 ? ' Termin' : ' Termine') + ' heute & morgen' : 'Heute & morgen frei') +
        (list ? '<div class="cal-list">' + list + '</div>' : '<div class="cal-empty"><div class="cal-empty-title">Keine Termine</div><div class="sub">in den nächsten drei Wochen</div></div>');
    }
    card.innerHTML = html;
    card.classList.toggle('week', view === 'week' && !!links.length);
    card.setAttribute('aria-label', 'Kalender, ' + (view === 'week' ? 'Wochenansicht' : 'Tagesansicht') + ' – OK wechselt');
  }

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
    if (!links.length) return Z.openSettings('calLinks');
    view = view === 'day' ? 'week' : 'day';
    Z.save('calendarView', view);
    render();
  });
  Z.hooks.settings.push(renderSettings);
  var weatherOptions = Z.hooks.cardOptions.today;
  Z.hooks.cardOptions.today = function (a) {
    if (a && a.id === 'calendarCard') return [
      { label: view === 'day' ? 'Wochenansicht' : 'Tagesansicht', icon: 'calendarDays', run: function () { $('calendarCard').click(); } },
      { label: 'Kalender aktualisieren', icon: 'refresh', run: load },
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
