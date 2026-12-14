#!/usr/bin/env python3
"""TV2K – automatic checks before every release (v50.6).

Runs the TV page in demo mode and the phone page against a small stand-in for the TV's phone server, fed with
the TV demo's own snapshot (made-up data only – nothing from a real home). Every check is a small story the owner
would notice if it broke: the pages open, the remote moves, lights switch one after another, Apple Home keeps its
accessory numbers, the Xbox only switches the TV it is at, the phone shows every tab.

  python3 tests/smoke.py            # all checks, screenshots of failures in tests/out/
Exit code 0 = all fine. Needs: pip install playwright && python -m playwright install chromium
"""
import asyncio, json, os, subprocess, sys, threading, http.server, urllib.parse, glob, traceback

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'main', 'assets'))
OUT = os.path.join(os.path.dirname(__file__), 'out')
TV = 'file://' + ROOT + '/web/index.html?demo'
PORT = 8779
SNAP = {'data': b'{}'}
RESULTS = []


# ---------------------------------------------------------------- the phone server, as far as the phone page needs it
class Phone(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def send(self, code, typ, body):
        self.send_response(code); self.send_header('Content-Type', typ); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        p = urllib.parse.urlparse(self.path).path
        if p == '/': return self.send(200, 'text/html', open(ROOT + '/phone/index.html', 'rb').read())
        if p.startswith('/brand/') and os.path.exists(ROOT + p): return self.send(200, 'image/png' if p.endswith('png') else 'image/svg+xml', open(ROOT + p, 'rb').read())
        if p.startswith('/fonts/') and os.path.exists(ROOT + '/web' + p): return self.send(200, 'font/woff2', open(ROOT + '/web' + p, 'rb').read())
        if p in ('/plan3d.js', '/icons.js', '/qrcode.js'): return self.send(200, 'application/javascript', open(ROOT + '/web' + p, 'rb').read())
        if p == '/api/hello': return self.send(200, 'application/json', b'{"zuhause":true,"room":"Wohnzimmer","ip":"127.0.0.1"}')
        if p == '/api/snap': return self.send(200, 'application/json', SNAP['data'])
        if p == '/api/state': return self.send(200, 'application/json', b'{"folders":[],"pages":{},"portrait":"contain"}')
        if p == '/api/peers': return self.send(200, 'application/json', b'{"tvs":[{"ip":"127.0.0.1","room":"Wohnzimmer","name":"Wohnzimmer"}]}')
        if p == '/api/log': return self.send(200, 'application/json', b'{"log":"Test\\n"}')
        if p == '/api/remote': return self.send(200, 'application/json', b'{"mode":"system","awake":true}')
        self.send(404, 'text/plain', b'')

    def do_POST(self):
        n = int(self.headers.get('content-length', 0)); self.rfile.read(n)
        self.send(200, 'application/json', b'{"ok":true}')


def serve():
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Phone).serve_forever()


# ---------------------------------------------------------------- helpers
def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok), detail))
    print(('  ok   ' if ok else '  FAIL ') + name + ('' if ok else '  – ' + str(detail)), flush=True)


async def shot(pg, name):
    os.makedirs(OUT, exist_ok=True)
    try: await pg.screenshot(path=os.path.join(OUT, name + '.png'))
    except Exception: pass


async def tv_checks(b):
    print('Fernseher (Demo)')
    pg = await b.new_page(viewport={'width': 960, 'height': 540})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(TV); await pg.wait_for_timeout(3500)
    check('Seite lädt ohne Fehler', not errs, errs[:3])

    for page in ['start', 'licht', 'lampen', 'musik', 'klima']:
        await pg.evaluate(f"Z.showPage('{page}', true)"); await pg.wait_for_timeout(1200)
        vis = await pg.evaluate(f"(()=>{{const s=document.querySelector('[data-page=\"{page}\"].page'); return !!s && !s.hidden && s.getBoundingClientRect().height>100}})()")
        check(f'Seite „{page}“ öffnet', vis and not errs, errs[-3:])
        if not vis: await shot(pg, 'tv-' + page)

    # the remote: the bar button opens its page
    await pg.evaluate("Z.showPage('start', true)"); await pg.wait_for_timeout(600)
    await pg.evaluate("document.querySelector('[data-key=\"nav:lampen\"]').focus()")
    await pg.keyboard.press('Enter'); await pg.wait_for_timeout(1500)
    check('Leiste: OK auf „Licht“ öffnet die Licht-Seite', await pg.evaluate("Z.state.page") == 'lampen')
    await pg.keyboard.press('ArrowDown'); await pg.wait_for_timeout(300)
    check('Licht-Seite: Fokus landet im Panel', await pg.evaluate("!!document.activeElement.closest('#lpSide')"))

    # ☰ on a light
    await pg.evaluate("document.querySelector('[data-key^=\"lampe:\"]').focus()")
    await pg.keyboard.press('ContextMenu'); await pg.wait_for_timeout(500)
    n = await pg.evaluate("document.querySelectorAll('#optionsList .option').length")
    check('☰ auf einer Lampe zeigt ihr Menü', n >= 2, n)
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)

    # lights: one command after another, the end state as asked
    r = await pg.evaluate("""(async()=>{const ids=Z.lights.list().map(l=>l.id).filter(i=>i.indexOf('wiz')<0);
        const t0=Date.now(); await Promise.all(ids.map(id=>Promise.resolve(Z.lights.setOn(id,false)).catch(()=>{})));
        const off=Z.lights.list().filter(l=>ids.indexOf(l.id)>=0&&l.on).length;
        await Promise.all(ids.map(id=>Promise.resolve(Z.lights.setOn(id,true)).catch(()=>{})));
        const on=Z.lights.list().filter(l=>ids.indexOf(l.id)>=0&&!l.on&&!l.offline).length;
        return {n:ids.length, offLeft:off, onMissing:on, ms:Date.now()-t0};})()""")
    check('Lichter: alle aus, dann alle an (nacheinander)', r['offLeft'] == 0 and r['onMissing'] == 0 and r['n'] > 0, r)

    # Apple Home: accessory numbers stay when an old shared copy arrives
    r = await pg.evaluate("""(()=>{Z.save('hapCfg', Object.assign(Z.load('hapCfg',{})||{}, {host:'demo-tv'})); Z.homekit.build();
        const a=JSON.stringify(Z.load('hapAids',{}).aids); const c=Z.load('hapCfg',{}); c.aids={'light:a':2}; c.next=3; Z.save('hapCfg',c);
        Z.homekit.build(); const b=JSON.stringify(Z.load('hapAids',{}).aids); const v=Object.values(JSON.parse(b));
        return {same:a===b, unique:new Set(v).size===v.length, n:v.length};})()""")
    check('Apple Home: Gerätenummern bleiben und sind eindeutig', r['same'] and r['unique'] and r['n'] > 10, r)

    # the Xbox switches only the TV it is at
    r = await pg.evaluate("""(()=>{let n=0; const o=Z.hisense.xbox, rd=Z.hisense.ready; Z.hisense.xbox=()=>{n++}; Z.hisense.ready=()=>true;
        const room=Z.state.room; Z.state.room='Schlafzimmer'; Z.save('xboxRoom','Wohnzimmer'); Z.xbox.play(); const away=n;
        Z.xbox.setRoom('Schlafzimmer'); Z.xbox.play(); const here=n; Z.hisense.xbox=o; Z.hisense.ready=rd; Z.state.room=room; Z.save('xboxRoom','');
        return {away:away, here:here};})()""")
    check('Xbox: schaltet nur den Fernseher um, an dem sie steckt', r == {'away': 0, 'here': 1}, r)

    # the robot's schedules: add, switch, delete (written to the demo robot)
    r = await pg.evaluate("""(async()=>{await Z.robot.loadDetails(true); const n0=Z.robot.timers().length;
        await Z.robot.addTimer({time:[7,30], days:[1,2,3], rooms:null}); await Z.robot.loadDetails(true); const n1=Z.robot.timers().length;
        const t=Z.robot.timers()[0]; await Z.robot.setTimer(t.id, !t.on); await Z.robot.delTimer(t.id); await Z.robot.loadDetails(true);
        return {n0:n0, n1:n1, n2:Z.robot.timers().length};})()""")
    check('Saugroboter: Zeitplan anlegen, schalten, löschen', r['n1'] == r['n0'] + 1 and r['n2'] == r['n0'], r)

    # Klima: a room opens and goes back
    await pg.evaluate("Z.showPage('klima', true)"); await pg.wait_for_timeout(1200)
    await pg.evaluate("document.querySelector('[data-key^=\"klima:room:\"]').click()"); await pg.wait_for_timeout(500)
    inroom = await pg.evaluate("!!document.querySelector('[data-key=\"klima:back\"]')")
    await pg.evaluate("document.querySelector('[data-key=\"klima:back\"]') && document.querySelector('[data-key=\"klima:back\"]').click()"); await pg.wait_for_timeout(400)
    check('Klima: Raum öffnen und zurück', inroom and await pg.evaluate("!document.querySelector('[data-key=\"klima:back\"]')"))

    # Ton: one entry per speaker, nothing twice
    r = await pg.evaluate("(()=>{const s=Z.ton.speakers(); const ids=s.map(x=>x.id); return {n:s.length, unique:new Set(ids).size===ids.length};})()")
    check('Ton: jeder Lautsprecher einmal', r['n'] > 0 and r['unique'], r)

    # the snapshot for the phone
    snap = await pg.evaluate("JSON.stringify(Z.phoneSnapshot())")
    j = json.loads(snap)
    check('Handy-Daten vollständig', all(k in j for k in ['lights', 'heating', 'purifier', 'robot', 'ton', 'plan']), [k for k in ['lights', 'heating', 'purifier', 'robot', 'ton', 'plan'] if k not in j])
    SNAP['data'] = snap.encode()
    check('keine Fehler im Lauf', not errs, errs[:3])
    if errs: await shot(pg, 'tv-errors')
    await pg.close()


async def phone_checks(b):
    print('Handy')
    pg = await b.new_page(viewport={'width': 390, 'height': 844})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(f'http://127.0.0.1:{PORT}/#pin=123456'); await pg.wait_for_timeout(2500)
    check('Handy lädt ohne Fehler', not errs, errs[:3])
    for tab, sel in [('house', '#house'), ('lights', '#lightList .lcard'), ('music', '#music'), ('remote', '#remote'), ('more', '#pagesGrid button')]:
        await pg.evaluate(f"document.querySelector('[data-t={tab}]').click()"); await pg.wait_for_timeout(1000)
        ok = await pg.evaluate(f"!!document.querySelector('{sel}') && !document.querySelector('{sel}').closest('[hidden]')")
        check(f'Handy-Tab „{tab}“', ok and not errs, errs[-3:])
        if not ok: await shot(pg, 'phone-' + tab)
    await pg.evaluate("document.querySelector('#pagesGrid button').click()"); await pg.wait_for_timeout(1200)
    check('Handy: Luft & Temperatur', await pg.evaluate("document.querySelectorAll('#kBody .kroom').length") > 0)
    await pg.evaluate("document.querySelector('[data-t=lights]').click()"); await pg.wait_for_timeout(800)
    await pg.evaluate("document.querySelector('#lightList .lname') && document.querySelector('#lightList .lname').click()"); await pg.wait_for_timeout(500)
    check('Handy: Lampe aufklappen zeigt Einstellungen', await pg.evaluate("!!document.querySelector('#lightList .ldetail .drow select')"))
    check('Handy: keine Fehler im Lauf', not errs, errs[:3])
    if errs: await shot(pg, 'phone-errors')
    await pg.close()


def js_syntax():
    print('JavaScript')
    bad = []
    for f in sorted(glob.glob(ROOT + '/web/*.js')):
        r = subprocess.run(['node', '--check', f], capture_output=True, text=True)
        if r.returncode: bad.append(os.path.basename(f) + ': ' + r.stderr.strip().splitlines()[-1])
    check('alle Skripte fehlerfrei lesbar', not bad, bad)


async def main():
    from playwright.async_api import async_playwright
    js_syntax()
    threading.Thread(target=serve, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for fn in (tv_checks, phone_checks):
            try: await fn(b)
            except Exception as e:
                check(fn.__name__ + ' lief durch', False, traceback.format_exc().splitlines()[-1])
        await b.close()
    bad = [r for r in RESULTS if not r[1]]
    print(f'\n{len(RESULTS) - len(bad)} von {len(RESULTS)} Prüfungen ok')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    asyncio.run(main())
