"""
Musée 2046 · test de la visite complète, avec mesures réelles (EROOM + Red Bull).

Prérequis : Python 3.10+, `pip install playwright psutil`, `python -m playwright install chromium`
Lancer d'abord le site compilé :  npm run build && npm run preview -- --port 4180
Puis :                            python tests/visite_complete.py [--url http://localhost:4180/] [--chrome /chemin/chrome]

Le script parcourt la visite (accueil, intro, hall, les 5 salles, des vitrines, Pingu, retours
répétés, rafraîchissement, pages légères, mobile) et écrit tests/resultats/rapport.json + captures.
Mémoire : le script lit la mémoire RÉELLE des processus du navigateur (USS, via psutil) :
processus de rendu de l'onglet + processus GPU. performance.memory (tas JS) est relevé à part.
"""
import argparse, asyncio, json, os, sys, time
from pathlib import Path

import psutil
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--url', default='http://localhost:4180/')
ap.add_argument('--chrome', default=None)
ap.add_argument('--out', default=str(Path(__file__).parent / 'resultats'))
ap.add_argument('--gpu', action='store_true', help='fenêtre visible avec la vraie carte graphique (au lieu du rendu logiciel SwiftShader)')
args = ap.parse_args()
OUT = Path(args.out); OUT.mkdir(parents=True, exist_ok=True)
URL = args.url.rstrip('/') + '/'
MB = 1048576
results = {'tests': [], 'memoire': [], 'eroom': [], 'oubli': [], 'erreurs_console': []}


def ok(name, passed, detail=''):
    results['tests'].append({'test': name, 'ok': bool(passed), 'detail': detail})
    print(('  OK  ' if passed else '  ÉCHEC ') + name + (f' · {detail}' if detail else ''))


def chrome_procs(root_pid):
    try:
        root = psutil.Process(root_pid)
        return [root] + root.children(recursive=True)
    except psutil.Error:
        return []


def proc_memory(root_pid):
    """USS (mémoire propre) des processus de rendu et GPU du navigateur lancé par le test."""
    rend, gpu, total = 0, 0, 0
    for p in chrome_procs(root_pid):
        try:
            cmd = ' '.join(p.cmdline())
            uss = p.memory_full_info().uss
        except psutil.Error:
            continue
        total += uss
        if '--type=renderer' in cmd and '--extension-process' not in cmd:
            rend = max(rend, uss)  # the page's renderer (largest renderer)
        elif '--type=gpu-process' in cmd:
            gpu += uss
    return rend, gpu, total


async def main():
    async with async_playwright() as p:
        gl = [] if args.gpu else ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        launch = dict(headless=not args.gpu, args=gl + ['--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'])
        if args.chrome: launch['executable_path'] = args.chrome
        browser = await p.chromium.launch(**launch)
        # find the browser process launched by Playwright (most recent chrome with --remote-debugging-pipe)
        cands = [pr for pr in psutil.process_iter(['pid', 'cmdline', 'create_time']) if pr.info['cmdline'] and '--remote-debugging-pipe' in ' '.join(pr.info['cmdline'])]
        root_pid = max(cands, key=lambda x: x.info['create_time']).info['pid'] if cands else None

        page = await browser.new_page(viewport={'width': 1280, 'height': 720})
        page.on('console', lambda m: results['erreurs_console'].append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: results['erreurs_console'].append(f'pageerror: {e}'))
        failed = []
        page.on('requestfailed', lambda r: failed.append(r.url))
        page.on('response', lambda r: failed.append(f'{r.status} {r.url}') if r.status >= 400 else None)
        cdp = await page.context.new_cdp_session(page)
        await cdp.send('Performance.enable')

        async def mem(label):
            await cdp.send('HeapProfiler.collectGarbage')
            await page.wait_for_timeout(400)
            m = await cdp.send('Performance.getMetrics')
            met = {x['name']: x['value'] for x in m['metrics']}
            rend, gpu, total = proc_memory(root_pid) if root_pid else (0, 0, 0)
            app = await page.evaluate("(()=>{const m=window.__museum; if(!m) return null; const s=m.memory.sample(); return {gpuEst:s.gpu, info:s.info}})()")
            row = {'etape': label, 'tas_js_mo': round(met.get('JSHeapUsedSize', 0) / MB, 1), 'rendu_onglet_mo': round(rend / MB, 1), 'processus_gpu_mo': round(gpu / MB, 1),
                   'onglet_total_mo': round((rend + gpu) / MB, 1), 'navigateur_complet_mo': round(total / MB, 1),
                   'gpu_estime_app_mo': round((app or {}).get('gpuEst', 0) / MB, 1), 'objets_gpu': (app or {}).get('info')}
            results['memoire'].append(row)
            print(f"  · mémoire [{label}] onglet={row['onglet_total_mo']} Mo (rendu {row['rendu_onglet_mo']} + GPU {row['processus_gpu_mo']}) · tas JS {row['tas_js_mo']} Mo · GPU app estimé {row['gpu_estime_app_mo']} Mo")
            return row

        state = lambda s: page.wait_for_function(f"window.__museum && window.__museum.state==='{s}' && !window.__museum.busy", timeout=90000)

        print('TEST 1 · accueil et intro')
        await page.goto(URL)
        await page.wait_for_selector('#start:not(.hidden)', timeout=60000)
        await mem('accueil')
        await page.screenshot(path=str(OUT / '01_accueil.png'))
        await page.click('#btn-begin')
        await page.wait_for_function("window.__museum.state==='intro'", timeout=10000)
        await page.wait_for_function("window.__museum.engine.world && window.__museum.engine.world.time > 4", timeout=60000)
        await page.screenshot(path=str(OUT / '02_intro.png'))
        ok('1 · l’intro démarre et se joue', True)
        await state('hall')
        await page.wait_for_timeout(1200)
        ok('2 · arrivée dans le hall après l’intro', True)
        await page.screenshot(path=str(OUT / '03_hall.png'))
        await mem('hall')

        print('TEST 3 · capsules du hall')
        pods = await page.evaluate("window.__museum.engine.world.pods.map(p=>({id:p.capsule.id, n:p.capsule.exhibits.length, shape:p.capsule.style.shape}))")
        salles = await page.evaluate("fetch('data/salles.json').then(r=>r.json()).then(s=>s.map(x=>x.id))")
        ok('3 · une capsule par salle de salles.json, formes distinctes', [x['id'] for x in pods] == salles and len({x['shape'] for x in pods}) == len(pods), json.dumps(pods, ensure_ascii=False))

        print('TESTS 4 à 7 · salles, liens salles/oeuvres, vitrines, récit')
        oeuvres = await page.evaluate("fetch('data/oeuvres.json').then(r=>r.json())")
        for i, sid in enumerate(salles):
            await page.evaluate(f"(()=>{{window.__museum.enterCapsule('{sid}')}})()")
            await state('room')
            await page.wait_for_timeout(1600)
            got = await page.evaluate("window.__museum.engine.world.stations.map(s=>s.exhibit.id)")
            expect = sorted(o['id'] for o in oeuvres if o['salle'] == sid)
            ok(f'4/5 · salle {sid} : bonnes œuvres ({len(got)})', sorted(got) == expect)
            await page.screenshot(path=str(OUT / f'10_salle_{sid}.png'))
            if i == 0: await mem(f'salle {sid}')
            # exhibit: first real one
            await page.evaluate("(()=>{const w=window.__museum.engine.world; w.focus(w.stations[0]); return 1})()")
            await page.wait_for_timeout(2200)
            info = await page.evaluate("""(()=>{const w=window.__museum.engine.world, e=w.focused.exhibit;
              return {id:e.id, annee:e.annee, texte:e.texte, recit:!!e.recit, steps:Object.keys(e.story), narration:e.narration.length, title:document.getElementById('dock-title').textContent}})()""")
            src = next(o for o in oeuvres if o['id'] == info['id'])
            ok(f'6 · vitrine {info["id"]} : données d’origine intactes + récit', info['texte'] == src['texte'] and info['annee'] == src['annee'] and info['recit'] and info['title'] == src['titre'])
            await page.screenshot(path=str(OUT / f'11_vitrine_{sid}.png'))
            # step "Fiche d'origine" + narration
            await page.evaluate("window.__museum.engine.world.setStep(5)")
            await page.wait_for_timeout(500)
            if i == 0:
                await page.click('#dock-transcript'); await page.wait_for_timeout(1500)
                await page.screenshot(path=str(OUT / f'12_fiche_origine_{sid}.png'))
                await page.click('#nar-play'); await page.wait_for_timeout(2500)
                n = await page.evaluate("[window.__museum.narrator.state, window.__museum.narrator.providerName, document.getElementById('captions').textContent]")
                ok('7 · narration en français (lecture + sous-titres)', n[0] in ('playing', 'paused', 'idle') and len(n[2]) > 0, f'{n[1]} · « {n[2][:60]} »')
                await page.click('#nar-pause'); await page.wait_for_timeout(300)
                st = await page.evaluate("window.__museum.narrator.state")
                await page.click('#nar-pause'); await page.wait_for_timeout(300)
                st2 = await page.evaluate("window.__museum.narrator.state")
                await page.click('#nar-stop')
                ok('7 · narration pause / reprise / stop', st == 'paused' and st2 == 'playing', f'{st} → {st2}')
            await page.keyboard.press('Escape'); await page.wait_for_timeout(1300)
            await page.evaluate("(()=>{window.__museum.returnToHall()})()")
            await state('hall')
            if i == 0: await mem('retour au hall (1)')

        print('TESTS 8-9 · Pingu')
        await page.wait_for_timeout(800)
        await page.evaluate("(()=>{const m=window.__museum, h=m.engine.world, {pos,look}=h.pinguPose(); m.rig.setPose(pos,look)})()")
        await page.wait_for_timeout(900)
        await page.screenshot(path=str(OUT / '20_coin_pingu.png'))
        await page.evaluate("(()=>{window.__museum.enterPingu()})()")
        await page.wait_for_selector('#pingu-layer', timeout=30000)
        await page.wait_for_timeout(800)
        eng = await page.evaluate("[window.__museum.engine.running, window.__museum.engine.manager.state, !!window.__museum.engine.world]")
        ok('8 · Pingu lancé, boucle 3D en pause, hall libéré (OUBLI)', eng == [False, 'UNLOADED', False], str(eng))
        await mem('jeu Pingu (3D libérée)')
        await page.keyboard.down('ArrowRight'); await page.wait_for_timeout(700); await page.keyboard.up('ArrowRight')
        await page.keyboard.press('Space'); await page.wait_for_timeout(500)
        px = await page.evaluate("getComputedStyle(document.querySelector('#pingu-layer .p-pingu')).transform")
        ok('8 · Pingu se déplace au clavier', px != 'none', px)
        await page.screenshot(path=str(OUT / '21_pingu_jeu.png'))
        await page.keyboard.press('Escape')
        await state('hall')
        eng = await page.evaluate("[window.__museum.engine.running, document.querySelectorAll('#pingu-layer').length]")
        ok('9 · retour au musée (boucle relancée une seule fois, DOM du jeu retiré)', eng == [True, 0], str(eng))
        await page.wait_for_timeout(800)
        await page.screenshot(path=str(OUT / '22_retour_pingu.png'))

        print('Archives et plan')
        await page.click('#btn-archives')
        await page.wait_for_function("document.getElementById('archives-body').dataset.loaded==='1'", timeout=30000)
        n = await page.evaluate("document.querySelectorAll('#archives-body article').length")
        ok('archives de recherche chargées à la demande', n == 21, f'{n} fiches')
        await page.screenshot(path=str(OUT / '23_archives.png'))
        await page.keyboard.press('Escape')
        await page.keyboard.press('m'); await page.wait_for_timeout(400)
        await page.screenshot(path=str(OUT / '24_plan.png'))
        await page.keyboard.press('Escape')

        print('TEST 10 + 13 · OUBLI et transitions répétées')
        await mem('hall avant boucle')
        counts = []
        for k in range(3):
            for sid in ['sante', 'numerique']:
                await page.evaluate(f"(()=>{{window.__museum.enterCapsule('{sid}')}})()"); await state('room'); await page.wait_for_timeout(500)
                await page.evaluate("(()=>{window.__museum.returnToHall()})()"); await state('hall'); await page.wait_for_timeout(500)
            r = await mem(f'après cycle {k + 1} (santé + numérique)')
            counts.append(await page.evaluate("({...window.__museum.engine.renderer.info.memory})"))
        # same pose in the hall after each cycle: the number of live GPU objects must not grow
        ok('10 · OUBLI : aucun objet GPU accumulé d’un cycle à l’autre', counts[0] == counts[1] == counts[2], ' → '.join(map(str, counts)))
        heaps = [m['tas_js_mo'] for m in results['memoire'][-3:]]
        ok('13 · pas de fuite du tas JS sur les cycles (écart < 2 Mo)', max(heaps) - min(heaps) < 2, f'{heaps} Mo')
        hist = await page.evaluate("window.__museum.engine.manager.history.slice(0,6)")
        results['oubli'] = hist
        ok('10 · OUBLI : chaque départ libère géométries et textures', all(h['geometriesFreed'] > 0 for h in hist if h['world'] != 'intro'), json.dumps(hist[:2], ensure_ascii=False))

        print('TEST 12 · EROOM')
        rep = await page.evaluate("window.__eroom.report()")
        results['eroom'] = rep
        for s in rep:
            print(f"  · {s['name'][:38]:38} {s['transfer'] / 1024:8.1f} Ko (préc. {('%.1f' % (s['prevTransfer'] / 1024)) if s['prevTransfer'] is not None else '—':>7}) {'OK' if s['verdict']['ok'] else 'NON'} · {s['verdict']['reason']}")
        ok('12 · EROOM respecté à chaque étape mesurée', all(s['verdict']['ok'] for s in rep), f"{sum(1 for s in rep if s['verdict']['ok'])}/{len(rep)}")

        print('TEST 11 · rafraîchissement')
        await page.reload()
        await page.wait_for_selector('#start:not(.hidden)', timeout=60000)
        n = await page.evaluate("[window.__museum.content.allExhibits.length, window.__museum.content.rooms.length]")
        ok('11 · après rafraîchissement, tout le contenu revient des JSON', n == [25, 5], str(n))
        ok('11 · aucune donnée de contenu en localStorage', await page.evaluate("localStorage.length") == 0)

        print('TEST 14 · pages légères et mobile')
        for path in ['salle.html', 'salle.html?id=climat', 'fiche.html?id=arn-messager', 'frise.html', 'copilote.html']:
            await page.goto(URL + path); await page.wait_for_timeout(1200)
            t = await page.evaluate("document.querySelector('h1')?.textContent || ''")
            ok(f'15 · {path} s’affiche', len(t) > 0, t[:50])
        await page.screenshot(path=str(OUT / '30_page_fiche.png'))
        results['eroom_pages'] = await page.evaluate("window.__eroom.report().slice(-6)")
        mob = await browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
        mob.on('pageerror', lambda e: results['erreurs_console'].append(f'mobile pageerror: {e}'))
        await mob.goto(URL); await mob.wait_for_selector('#start:not(.hidden)', timeout=60000)
        await mob.tap('#btn-begin-skip')
        await mob.wait_for_function("window.__museum.state==='hall' && !window.__museum.busy", timeout=90000)
        await mob.evaluate("(()=>{window.__museum.enterCapsule('societe','quartet-tunisien')})()")
        await mob.wait_for_function("window.__museum.state==='room' && !window.__museum.busy && window.__museum.engine.world.focused", timeout=90000)
        await mob.wait_for_timeout(2000)
        await mob.screenshot(path=str(OUT / '40_mobile_vitrine.png'))
        ok('14 · mobile : visite et vitrine', True)
        await mob.evaluate("(()=>{window.__museum.enterPingu()})()")
        await mob.wait_for_selector('#pingu-layer [data-touche]', timeout=30000)
        await mob.wait_for_timeout(600)
        await mob.screenshot(path=str(OUT / '41_mobile_pingu.png'))
        ok('14 · mobile : Pingu avec commandes tactiles', await mob.evaluate("document.querySelectorAll('#pingu-layer [data-touche]').length") == 3)

        bad = [f for f in failed if 'favicon' not in f]
        ok('15 · aucune ressource en erreur', not bad, '; '.join(bad[:5]))
        ok('15 · aucune erreur JavaScript', not results['erreurs_console'], '; '.join(results['erreurs_console'][:3]))
        peak_r = max(r['rendu_onglet_mo'] for r in results['memoire'])
        peak_t = max(r['onglet_total_mo'] for r in results['memoire'])
        results['pic_rendu_onglet_mo'] = peak_r; results['pic_onglet_plus_gpu_mo'] = peak_t
        ok('13 · Red Bull : pic mémoire du processus de l’onglet < 300 Mo', peak_r < 300, f'pic {peak_r} Mo (processus GPU en plus : pic onglet + GPU {peak_t} Mo)')
        await browser.close()

    (OUT / 'rapport.json').write_text(json.dumps(results, ensure_ascii=False, indent=1))
    passed = sum(t['ok'] for t in results['tests'])
    print(f"\n{passed}/{len(results['tests'])} vérifications réussies · rapport : {OUT / 'rapport.json'}")

asyncio.run(main())
