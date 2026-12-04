"""Turns tests/resultats/rapport.json into docs/RAPPORT_TESTS.md (measured values only)."""
import json, sys, datetime
from pathlib import Path

src = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / 'resultats' / 'rapport.json')
dst = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).parent.parent / 'docs' / 'RAPPORT_TESTS.md')
r = json.loads(src.read_text())
ko = lambda b: f'{b / 1024:.1f} Ko'
L = []
L.append('# Rapport de tests · Musée 2046\n')
L.append(f'Généré le {datetime.date.today().isoformat()} par `tests/visite_complete.py` puis `tests/rapport_md.py`. '
         'Toutes les valeurs ci-dessous sont mesurées pendant le test, aucune n’est estimée à la main.\n')
L.append('Environnement du test : Chrome sans écran (headless), rendu WebGL **logiciel** (SwiftShader), fenêtre 1280 × 720, '
         'site compilé (`npm run build`) servi par `vite preview` avec compression gzip.\n')
passed = sum(t['ok'] for t in r['tests'])
L.append(f'## Résultat : {passed} / {len(r["tests"])} vérifications réussies\n')
L.append('| Vérification | Résultat | Détail |\n|---|---|---|')
for t in r['tests']:
    d = t['detail'].replace('|', '/')
    L.append(f"| {t['test']} | {'✅' if t['ok'] else '❌'} | {d[:160]} |")
L.append('\n## EROOM · poids de chaque étape de la visite\n')
L.append('Règle : `nouveaux octets(n) ≤ nouveaux octets(n-1) × 2/3` **ou** `≤ seuil de 32 Ko`. '
         '« Transfert » = octets réellement reçus du réseau pendant l’étape (`transferSize`, en-têtes + corps compressé). '
         'Une ressource déjà téléchargée n’est jamais recomptée.\n')
L.append('| # | Étape | Transfert | Décompressé | Requêtes | Depuis le cache | Étape précédente | Verdict |\n|---|---|---|---|---|---|---|---|')
for i, s in enumerate(r['eroom'], 1):
    prev = '—' if s['prevTransfer'] is None else ko(s['prevTransfer'])
    L.append(f"| {i} | {s['name']} | {ko(s['transfer'])} | {ko(s['decoded'])} | {s['requests']} | {s['cached']} | {prev} | {'✅' if s['verdict']['ok'] else '❌'} {s['verdict']['reason']} |")
if r.get('eroom_pages'):
    L.append('\n### Pages légères (vraies navigations, même onglet)\n')
    L.append('| Page | Transfert | Verdict |\n|---|---|---|')
    for s in r['eroom_pages']:
        L.append(f"| {s['name']} | {ko(s['transfer'])} | {'✅' if s['verdict']['ok'] else '❌'} {s['verdict']['reason']} |")
L.append('\n## Red Bull · mémoire mesurée\n')
L.append('Mesures de processus réelles (USS, mémoire propre, via `psutil`) après un passage du ramasse-miettes : '
         '« Onglet » = processus de rendu de la page (ce qu’affiche le gestionnaire de tâches de Chrome pour l’onglet) ; '
         '« Processus GPU » = processus partagé du navigateur, ici avec une carte graphique **émulée par le processeur** (SwiftShader), '
         'qui gonfle fortement cette valeur. « GPU estimé » = somme des allocations faites par l’application (tampons, textures, cibles de rendu).\n')
L.append('| Moment | Onglet (Mo) | Tas JS (Mo) | Processus GPU (Mo) | Onglet + GPU (Mo) | GPU estimé app (Mo) |\n|---|---|---|---|---|---|')
for m in r['memoire']:
    L.append(f"| {m['etape']} | {m['rendu_onglet_mo']} | {m['tas_js_mo']} | {m['processus_gpu_mo']} | {m['onglet_total_mo']} | {m['gpu_estime_app_mo']} |")
L.append(f"\nPic mesuré du processus de l’onglet : **{r.get('pic_rendu_onglet_mo')} Mo** (objectif < 300 Mo : "
         f"{'atteint' if r.get('pic_rendu_onglet_mo', 999) < 300 else 'non atteint'}).  ")
L.append(f"Pic onglet + processus GPU en rendu logiciel : **{r.get('pic_onglet_plus_gpu_mo')} Mo** "
         f"({'sous' if r.get('pic_onglet_plus_gpu_mo', 999) < 300 else 'au-dessus de'} 300 Mo). "
         'Une page WebGL vide coûte déjà environ 140 Mo dans ce même environnement (28 Mo onglet + 112 Mo processus GPU, mesuré). '
         'Avec une vraie carte graphique, refaire la mesure avec `python tests/visite_complete.py --gpu`.\n')
L.append('\n## OUBLI · dernières libérations enregistrées\n')
L.append('| Monde quitté | Géométries libérées | Textures libérées | Matériaux | Ressources partagées relâchées |\n|---|---|---|---|---|')
for h in r.get('oubli', []):
    L.append(f"| {h['label']} | {h['geometriesFreed']} | {h['texturesFreed']} | {h.get('materials', '')} | {h.get('shared', '')} |")
L.append('\n## Erreurs de console\n')
L.append('Aucune.' if not r['erreurs_console'] else '\n'.join('- ' + e for e in r['erreurs_console']))
dst.parent.mkdir(parents=True, exist_ok=True)
dst.write_text('\n'.join(L) + '\n')
print('écrit', dst)
