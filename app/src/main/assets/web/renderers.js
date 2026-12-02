/* Zuhause – other speakers and TVs in the Wi-Fi: anything that announces itself as a
 * DLNA/UPnP "MediaRenderer" (many Samsung soundbars, the Hisense TV, AV receivers …).
 * Shows a card per device with volume and mute (UPnP RenderingControl, local network only).
 * Sonos has its own, richer module and is skipped here. AirPlay itself is Apple's sending
 * protocol – a Fire TV cannot send to or steer AirPlay; that stays on the iPhone. */
(function () {
  'use strict';

  var $ = Z.$;
  var ST = 'urn:schemas-upnp-org:device:MediaRenderer:1';
  var RC = 'urn:schemas-upnp-org:service:RenderingControl:1';
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var devices = Z.load('renderers', []);      // [{id, name, model, maker, tv, control}]
  var info = {};                                // id → {volume, muted, offline}
  var lastScan = 0;

  // ------------------------------------------------------------ discovery
  function scan() {
    lastScan = Date.now();
    if (DEMO) { devices = demo(); render(); return Promise.resolve(); }
    if (!Z.isNative) return Promise.resolve();
    return Z.nativeAsync('discover', ST, 3000).then(JSON.parse).then(function (locations) {
      return Promise.all(locations.map(function (loc) { return describe(loc).catch(function () { return null; }); }));
    }).then(function (list) {
      var seen = {};
      devices = list.filter(function (d) { return d && !seen[d.id] && (seen[d.id] = true); });
      Z.save('renderers', devices);
      render();
      refresh();
    }).catch(function () { /* keep the last known list */ });
  }
  function describe(location) {
    return Z.http('GET', location, {}, null).then(function (r) {
      var xml = new DOMParser().parseFromString(r.text || '', 'text/xml');
      var text = function (tag) { var n = xml.getElementsByTagName(tag)[0]; return n ? n.textContent.trim() : ''; };
      var maker = text('manufacturer'), name = text('friendlyName'), model = text('modelName') || text('modelDescription');
      if (/sonos|amazon/i.test(maker)) return null;            // Sonos has its own module; skip Fire TVs
      var control = null;
      Array.prototype.forEach.call(xml.getElementsByTagName('service'), function (s) {
        var type = (s.getElementsByTagName('serviceType')[0] || {}).textContent || '';
        if (type.indexOf('RenderingControl') >= 0 && !control) control = (s.getElementsByTagName('controlURL')[0] || {}).textContent;
      });
      if (!control) return null;
      return {
        id: text('UDN') || location, name: name || maker || 'Lautsprecher', model: [maker, model].filter(Boolean).join(' '),
        tv: /tv|television|vidaa|hisense/i.test(name + ' ' + model + ' ' + maker + ' ' + text('deviceType')),
        control: new URL(control.trim(), location).href
      };
    });
  }

  // ------------------------------------------------------------ RenderingControl
  function soap(dev, action, args) {
    if (DEMO) return Promise.resolve(null);
    var body = '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ' +
      's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:' + action + ' xmlns:u="' + RC + '">' +
      '<InstanceID>0</InstanceID><Channel>Master</Channel>' + (args || '') + '</u:' + action + '></s:Body></s:Envelope>';
    return Z.http('POST', dev.control, { 'Content-Type': 'text/xml; charset="utf-8"', 'SOAPACTION': '"' + RC + '#' + action + '"' }, body)
      .then(function (r) {
        if (r.status >= 400) throw new Error('UPnP ' + r.status);
        return new DOMParser().parseFromString(r.text || '', 'text/xml');
      });
  }
  function read(dev) {
    return Promise.all([soap(dev, 'GetVolume'), soap(dev, 'GetMute')]).then(function (res) {
      var v = res[0] && res[0].getElementsByTagName('CurrentVolume')[0];
      var m = res[1] && res[1].getElementsByTagName('CurrentMute')[0];
      info[dev.id] = { volume: v ? +v.textContent : (info[dev.id] || {}).volume, muted: m ? m.textContent === '1' : false };
    }).catch(function () { info[dev.id] = { offline: true }; });
  }
  function refresh() { return Promise.all(devices.map(read)).then(function () { Z.keepFocus(render); }); }
  function setVolume(dev, delta) {
    var i = info[dev.id] || (info[dev.id] = {});
    var v = Math.max(0, Math.min(100, (i.volume || 0) + delta));
    i.volume = v; i.muted = false;
    Z.keepFocus(render);
    soap(dev, 'SetVolume', '<DesiredVolume>' + v + '</DesiredVolume>').catch(function () { Z.toast(dev.name + ': Lautstärke ging nicht'); });
  }
  function toggleMute(dev) {
    var i = info[dev.id] || (info[dev.id] = {});
    i.muted = !i.muted;
    Z.keepFocus(render);
    soap(dev, 'SetMute', '<DesiredMute>' + (i.muted ? 1 : 0) + '</DesiredMute>').catch(function () { Z.toast(dev.name + ': Stummschalten ging nicht'); });
  }

  // ------------------------------------------------------------ cards
  function btn(key, name, label, run, extra) {
    var b = Z.el('button', 'round focusable' + (extra ? ' ' + extra : ''));
    b.dataset.key = key;
    b.setAttribute('aria-label', label);
    b.innerHTML = icon(name);
    b.addEventListener('click', run);
    return b;
  }
  function card(dev) {
    var i = info[dev.id] || {};
    var c = Z.el('div', 'renderer' + (i.offline ? ' offline' : ''));
    c.dataset.rid = dev.id;
    var ic = Z.el('span', 'circ');
    ic.innerHTML = icon(dev.tv ? 'tv' : 'speaker');
    c.appendChild(ic);
    var t = Z.el('div', 'sp-text');
    t.appendChild(Z.el('div', 'sp-room', dev.model || 'DLNA'));
    t.appendChild(Z.el('div', 'sp-title', dev.name));
    t.appendChild(Z.el('div', 'sp-artist', i.offline ? 'Nicht erreichbar' : i.muted ? 'Stumm' : 'Lautstärke ' + (i.volume != null ? i.volume : '–')));
    c.appendChild(t);
    if (!i.offline) {
      var ctr = Z.el('div', 'sp-controls');
      ctr.appendChild(btn('r:' + dev.id + ':mute', i.muted ? 'volumeOff' : 'volume', i.muted ? 'Ton an' : 'Stumm', function () { toggleMute(dev); }, i.muted ? 'on' : ''));
      ctr.appendChild(btn('r:' + dev.id + ':down', 'minus', 'Leiser', function () { setVolume(dev, -2); }));
      ctr.appendChild(Z.el('span', 'vol', i.volume != null ? String(i.volume) : '–'));
      ctr.appendChild(btn('r:' + dev.id + ':up', 'plus', 'Lauter', function () { setVolume(dev, 2); }));
      c.appendChild(ctr);
    }
    return c;
  }
  function render() {
    var frag = document.createDocumentFragment();
    devices.forEach(function (d) { frag.appendChild(card(d)); });
    Z.keepFocus(function () { Z.replace($('renderers'), frag); });
    Z.music.upnp = devices.length;
    Z.setWidgetEmpty('music', !(Z.music.sonos + Z.music.upnp));
  }

  // ------------------------------------------------------------ wiring
  Z.hooks.volume.push(function (a, dir) {
    var c = a && a.closest && a.closest('.renderer');
    if (!c) return false;
    var dev = devices.filter(function (d) { return d.id === c.dataset.rid; })[0];
    if (dev) setVolume(dev, dir * 2);
    return !!dev;
  });
  Z.hooks.resume.push(function () {
    render();
    if (Date.now() - lastScan > 10 * 60 * 1000) scan(); else refresh();
  });
  $('speakerScan').addEventListener('click', function () {
    Z.toast('Suche Lautsprecher im WLAN …');
    var s = $('sonosScan');
    if (s) s.click();
    scan().then(function () { Z.toast(devices.length ? devices.length + ' weitere Geräte gefunden' : 'Keine weiteren Geräte gefunden'); });
  });

  function demo() {
    info = { s: { volume: 18 }, h: { volume: 12, muted: true } };
    return [{ id: 's', name: 'Soundbar Wohnzimmer', model: 'Samsung HW-Q935', tv: false, control: '' },
      { id: 'h', name: 'Hisense 85E8S', model: 'Hisense VIDAA', tv: true, control: '' }];
  }
})();
