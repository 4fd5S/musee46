# Musée 2046

> « Nous venons d’un futur qui a appris à se souvenir des solutions, sans oublier les problèmes qui les ont rendues nécessaires. »

Musée 3D immersif réalisé pour La Nuit de l’Info 2026. Le visiteur arrive de 2046 par un portail, entre dans le hall des capsules, plonge dans cinq salles (Santé, Espace, Climat, Numérique, Société) et parcourt 25 souvenirs, de 2010 à 2046. Les faits réels sont datés et documentés ; les souvenirs imaginés sont signalés en orange, avec une mention explicite.

Défis intégrés : **OUBLI** (chaque salle quittée s’efface vraiment de la mémoire), **EROOM** (chaque étape pèse moins que la précédente), **Red Bull** (300 Mo de mémoire), **Pingu** (mini-jeu dans le hall), **Guide de 2046** (IA, côté serveur).

![Hall des capsules](docs/captures/03_hall.jpg)

## Lancer le projet

Prérequis : Node.js 18 ou plus récent.

```bash
npm install
npm run dev          # développement : http://localhost:5173
npm run build        # version de production dans dist/
npm run preview      # sert dist/ sur http://localhost:4173
```

En développement, Vite sert des centaines de petits modules : le panneau Éco-mémoire n’y est pas représentatif. Pour mesurer, utiliser `npm run build` puis `npm run preview`.

Le Guide de 2046 (`api/guide.js`) est une fonction Vercel. Il faut les variables d’environnement `GEMINI_API_KEY` et `GEMINI_MODEL` côté serveur. Sans elles, le widget passe en mode dégradé et renvoie vers la frise.

## La visite

| Étape | Ce qui se passe | Code |
|---|---|---|
| Accueil | Récit d’arrivée « depuis 2046 », choix du son et de la qualité, lien vers la visite sans 3D | `index.html` |
| Introduction | Un explorateur traverse un pont de lumière au-dessus de la Terre et entre dans le portail. Bouton « Passer l’intro » et touche `Échap` | `src/hall/world/intro.js` |
| Hall | 5 capsules (une par salle de `salles.json`), chacune avec sa forme : nacelle, orbe, graine, cristal, arche. Frise murale des 25 souvenirs dans l’ordre chronologique, colonne « fil des souvenirs », **coin de Pingu**, kiosque des **archives** | `src/hall/world/museum.js`, `capsules.js` |
| Entrée dans une salle | La capsule s’ouvre, la caméra y plonge, tunnel de lumière à la couleur de la salle | `src/hall/main.js`, `scene3d.js`, `world/portals.js` |
| Salles | 4 architectures différentes : couloir clinique chaleureux (Santé), couloir de baies de données (Numérique), anneau à ciel ouvert (Espace), bosquet sous des arches avec un sol d’eau (Climat), agora en hémicycle avec gradins (Société). Une arche « 2026 · aujourd’hui » sépare le réel de l’imaginé. Au fond, la fenêtre « 2046 → 2066 » et le portail de retour | `src/hall/world/rooms.js` |
| Souvenirs | En approchant ou en cliquant, la caméra cadre le panneau holographique, qui se lit en 6 étapes : Contexte, Problème, Découverte, Impact, Mémoire, Fiche d’origine. La narration lit le même texte et tourne les pages | `ui/holoPanel.js`, `audio/narration.js` |
| Retour | Portail du fond de salle, bouton « Hall », touche `R`, ou on traverse le portail à pied | |

### Commandes

- **Ordinateur** : glisser pour regarder ; clic dans le vide pour le regard libre (`Échap` pour sortir) ; `W A S D` (ou `Z Q S D`) et `↑ ↓` pour marcher, `← →` pour tourner, `Maj` pour courir ; clic ou `Entrée` pour ouvrir.
- **Devant un souvenir** : `← →` pour les étapes, `Espace` pour la narration, `N` / `P` pour le souvenir suivant ou précédent, `Échap` pour quitter.
- **Partout** : `R` hall · `M` plan · `T` visite sans 3D · `V` son · `H` aide.
- **Tactile** : joystick sous le pouce gauche, glisser à droite pour regarder, toucher pour ouvrir. Dans Pingu, des boutons tactiles apparaissent.
- **Sans se déplacer** : le bouton *Plan* conduit la caméra vers n’importe quelle salle ou n’importe quel souvenir. La visite sans 3D (`salle.html`, `fiche.html`, `frise.html`) reprend tout le contenu.

## Les données

Les fichiers de `public/data/` sont la **source de vérité**. Ils ne sont jamais modifiés par le site, ni recopiés dans `localStorage`.

| Fichier | Rôle | Chargé |
|---|---|---|
| `salles.json` | Les 5 salles du musée (= les 5 capsules du hall) | au démarrage |
| `oeuvres.json` | Les 25 souvenirs, rangés dans leur salle par le champ `salle` | au démarrage |
| `correspondances.json` | **Nouveau.** Relations explicites par identifiants : salle → capsule de recherche, œuvre → fiche de recherche, écarts relevés, images manquantes | au démarrage |
| `recits/<salle>.json` | **Nouveau.** Couche de récit pour les visiteurs (voir plus bas), un fichier par salle | à l’entrée dans la salle |
| `awareness.json` | Mur « 2046 → 2066 » de chaque salle | à la première salle |
| `achievements.json`, `sources.json` | Fiches de recherche sourcées et leurs 44 sources | à la demande (étape « Fiche d’origine », archives) |
| `capsules.json`, `timelines.json` | Questions des capsules de recherche ; frise de recherche | `capsules.json` au démarrage |

**Relations.** Une salle (`salles.json`) contient les œuvres dont le champ `salle` porte son identifiant, triées par année. Cinq œuvres réelles sont reliées à une fiche de recherche sourcée (`arn-messager` → `HEALTH-003`, `ciseaux-crispr` → `HEALTH-002`, `telescope-webb` → `SPACE-001`, `accord-paris` → `CLIMATE-001`, `alphafold` → `TECH-002`). L’étape « Fiche d’origine » montre alors leurs sources.

**Écarts relevés, non tranchés en silence** (aussi visibles dans les archives) :
- `telescope-webb` : 2021 dans `oeuvres.json` (lancement) contre 2022 dans `achievements.json` (premières images). Deux événements différents ; le musée affiche les deux.
- `arn-messager` et `ciseaux-crispr` : pas de contradiction, des précisions complémentaires.
- **10 œuvres réelles n’ont aucune source** dans les données (liste dans `correspondances.json`). Le panneau l’indique : « source à rattacher ».
- **Les images** `img/*.svg` citées par `oeuvres.json` n’existent dans aucune branche. Le musée 3D utilise des modèles faits en code ; les pages légères affichent l’année à la place.
- Les capsules de recherche **Transports** et **Culture** n’ont pas de salle : leurs fiches restent consultables dans les archives.

### La couche de récit

Les textes des panneaux ont été réécrits en français plus humain, salle par salle, avec une voix propre à chacune : l’attente au chevet en Santé, l’écoute du ciel en Espace, l’obstination en Climat, les outils qui ouvrent en Numérique, l’art de s’asseoir ensemble en Société. Règles appliquées :

- aucun fait, chiffre, nom ou date qui ne figure déjà dans `oeuvres.json` (et, pour les cinq œuvres reliées, dans `achievements.json`) ;
- quand les données ne disent pas quel était le problème, le récit pose une question au lieu d’inventer ;
- chaque souvenir imaginé commence par « Souvenir imaginé » ;
- le texte d’origine reste lisible, sans réécriture, à l’étape « Fiche d’origine » et sur `fiche.html`.

Chaque salle a une ouverture (sur la bannière d’entrée, à écouter avec « Écouter la salle »), une introduction et un mot de la fin (sur la fenêtre 2046, à écouter avec `Entrée` devant elle).

## OUBLI

« Chaque salle laisse un souvenir. Chaque voyage demande de laisser partir quelque chose. »

`src/hall/oubli/roomManager.js` gère un seul monde actif (intro, hall ou une salle), avec un cycle de vie explicite :

```
UNLOADED → LOADING → ACTIVE → LEAVING → DISPOSING → UNLOADED
```

- **LOADING** : `import()` du code du monde et chargement de ses données (`loadRoom`), puis compilation des shaders pendant le tunnel.
- **LEAVING** : la salle se dissout en particules de lumière (sauf si les animations sont réduites). La narration s’arrête et les cibles interactives sont retirées.
- **DISPOSING** : géométries, matériaux et textures libérés (`utils/dispose.js`). Les écouteurs, minuteries, animations en cours et éléments DOM temporaires sont relâchés par le `Scope` du monde (`oubli/scope.js`). Toutes les références sont mises à `null`.
- **Ressources partagées** : `oubli/shared.js` compte les références (par exemple la texture des particules). Une ressource n’est détruite que lorsque plus aucun monde ne l’utilise.
- À chaque départ, un message discret indique le nombre réel de géométries et de textures libérées (compteurs du moteur avant et après).
- Rien n’est supprimé des données : un rafraîchissement recharge tout depuis les JSON.

Pendant le jeu Pingu, le hall lui-même est oublié et la boucle 3D arrêtée ; il est reconstruit au retour.

## EROOM · Numérique essentiel

`src/eroom.js` mesure le poids de **chaque étape** de la visite avec l’API Resource Timing (`transferSize`, `encodedBodySize`, `decodedBodySize`). La règle est vérifiée en direct dans le panneau **Éco-mémoire** (en bas à gauche) :

```
nouveaux octets(étape n) ≤ nouveaux octets(étape n-1) × 2/3   ou   ≤ 32 Ko
```

- **Méthode.** Le musée 3D tient sur une seule page. Chaque étape (accueil, intro, hall, salle, vitrine, Pingu, archives) ouvre une mesure, et seules les ressources téléchargées pendant l’étape comptent. Le code et les données déjà reçus ne sont jamais recomptés. Les vraies navigations (`salle.html`, `fiche.html`…) continuent la même chaîne grâce à `sessionStorage`, qui ne contient que des mesures.
- **Ce qui est distingué** : octets transférés (compressés, en-têtes compris), taille décompressée, ressources venues du cache, ressources d’autres domaines non mesurables (comptées à part, jamais assimilées à zéro).
- **Seuil de 32 Ko.** C’est l’ordre de grandeur mesuré d’une salle complète (code de la salle + récit + données de sensibilisation, compressés). En dessous, une étape coûte moins qu’une petite image.
- **La première page n’est pas gonflée.** Elle contient le moteur 3D (three.js) et les données de départ. Tout le reste est découpé et chargé à la demande : intro, hall, salles, Pingu, Guide et archives sont des morceaux séparés (`import()`).

Mesures réelles de la dernière exécution des tests : première page 187 Ko, hall 17 Ko, première salle 13 Ko, première « Fiche d’origine » avec ses sources 24 Ko, salles suivantes 2 à 3 Ko, Pingu 5 Ko, retours 0 Ko. Les 33 étapes respectent la règle (souvent grâce au seuil, puisque beaucoup d’étapes pèsent presque rien). Le détail complet est dans [`docs/RAPPORT_TESTS.md`](docs/RAPPORT_TESTS.md).

## Red Bull · 300 Mo

Trois grandeurs différentes, jamais mélangées :

| Grandeur | Où la voir | Mesure (test automatique) |
|---|---|---|
| Mémoire du processus de l’onglet | Gestionnaire de tâches de Chrome (`Maj+Échap`) | pic **123 Mo** |
| Tas JavaScript | Panneau Éco-mémoire, DevTools | 6 à 15 Mo, stable sur les cycles |
| Allocations GPU de l’application | Panneau Éco-mémoire (estimation calculée : tampons + textures + cibles de rendu) | 7 à 38 Mo |
| Processus GPU du navigateur (partagé) | Gestionnaire de tâches, ligne « Processus GPU » | 168 à 209 Mo **en rendu logiciel** |

Optimisations appliquées : un seul monde en mémoire (OUBLI) ; pas d’antialiasing sur le canevas (inutile avec le post-traitement : −15 Mo) ; cibles de rendu 8 bits au lieu de 16 bits ; résolution limitée (×1,5 en qualité Élevée) ; textures des panneaux sans mipmaps ; panneaux lus en basse résolution et passés en haute résolution seulement pendant la lecture ; pixels des panneaux fixes libérés de la page une fois envoyés au GPU ; aperçus des capsules créés au survol et détruits ensuite ; plantes et baies en instanciation ; carte d’environnement seulement en qualité Élevée (−16 Mo mesurés) ; qualité abaissée automatiquement si l’image saccade.

**Résultat honnête.** L’onglet reste sous 300 Mo avec une large marge (123 Mo au pic), et la mémoire ne grandit pas d’un aller-retour à l’autre (vérifié sur 6 allers-retours). Avec le processus GPU, le total mesuré atteint 315 Mo au pic, **mais dans un environnement de test sans carte graphique**, où le processeur émule le GPU. Une page WebGL vide y coûte déjà 140 Mo. Sur une machine avec une vraie carte graphique, refaites la mesure :

```bash
pip install playwright psutil && python -m playwright install chromium
npm run build && npm run preview -- --port 4180
python tests/visite_complete.py --gpu      # fenêtre visible, vraie carte graphique
```

## Pingu

Le jeu d’origine (`src/pingu.js`) est conservé tel quel. Deux ajouts seulement : des boutons tactiles sur les écrans tactiles, et la page de test `pingu-test.html` laissée comme banc d’essai. Dans le hall, **le monde de Pingu** est une plateforme ronde sur le côté : bordure lumineuse, anneau d’entrée qui tourne, flèches au-dessus d’un pingouin animé, panneau de présentation. On y entre en approchant puis `Entrée`, en cliquant, ou avec le bouton « Pingu ».

À l’entrée, le hall se dissout et il est libéré (OUBLI), la boucle 3D s’arrête (`engine.pause()`) et le jeu démarre. Au retour (« Retour au Hall » ou `Échap`), la boucle repart (une seule, jamais deux), et le hall est reconstruit face au coin de Pingu. Les événements `pingu:start` et `pingu:stop` du jeu sont toujours utilisés. Le bouton « Rejouer » ne fait pas revenir au musée par erreur.

## Architecture

```
index.html                    musée 3D (page d’accueil)
salle.html fiche.html frise.html copilote.html   pages légères (équipe M3/M5), visite sans 3D
src/main.js                   point d’entrée du musée
src/eroom.js                  mesure EROOM + panneau Éco-mémoire (partagé avec les pages légères)
src/pages.js src/style.css    pages légères (équipe)
src/pingu.js                  jeu Pingu (équipe)
src/guide-widget.js           widget du Guide (équipe), chargé au clic
api/guide.js                  fonction serveur du Guide (équipe)
src/hall/
  main.js                     orchestration de la visite, navigation, clavier, Pingu, archives
  scene3d.js                  moteur : rendu, post-traitement, boucle unique, transitions
  camera.js controls.js       caméra à la première personne, clavier, souris, tactile
  oubli/                      roomManager (cycle de vie), scope (écouteurs, minuteries, DOM), shared (compteur de références)
  perf/memory.js              mesures Red Bull
  data/content.js             données unifiées (salles + œuvres + récits + liens)
  world/intro.js astronaut.js portals.js museum.js capsules.js rooms.js models.js
  ui/interface.js holoPanel.js   interface, panneaux holographiques dessinés en canvas
  audio/narration.js sfx.js      narration (voix du navigateur, IA serveur, sous-titres), sons synthétisés
public/data/                  JSON (source de vérité) + recits/ + correspondances.json
tests/visite_complete.py      test de bout en bout avec mesures réelles
tests/rapport_md.py           génère docs/RAPPORT_TESTS.md
```

La narration utilise la voix française du navigateur. Pour une voix d’IA, définir `window.HUMANITY_TTS_ENDPOINT` vers une route serveur qui garde la clé (rien n’est exposé côté navigateur). Sans voix disponible, les sous-titres défilent seuls au rythme de la lecture.

## Fichiers

**Créés** : `src/eroom.js`, `src/hall/oubli/roomManager.js`, `src/hall/oubli/scope.js`, `src/hall/oubli/shared.js`, `src/hall/perf/memory.js`, `public/data/correspondances.json`, `public/data/recits/{sante,espace,climat,numerique,societe}.json`, `tests/visite_complete.py`, `tests/rapport_md.py`, `docs/RAPPORT_TESTS.md`, `docs/captures/`, `README.md`.

**Modifiés** : `index.html` (interface du musée et récit d’accueil), `src/main.js`, `src/hall/main.js`, `src/hall/scene3d.js`, `src/hall/data/content.js` (bâti sur `salles.json` et `oeuvres.json`), `src/hall/world/{museum,capsules,rooms,models,intro}.js`, `src/hall/ui/{interface,holoPanel}.js`, `src/hall/audio/narration.js` (volume, rythme de guide), `src/hall/effects/particles.js`, `src/hall/utils/{dispose,tween}.js`, `src/hall/styles/main.css`, `src/pages.js` (panneau Éco-mémoire), `src/pingu.js` (boutons tactiles), `copilote.html` (bouton en double retiré, icône), `docs/humanity2046/README.md`, `.gitignore`.

**Conservés sans changement** : `public/data/salles.json`, `oeuvres.json`, `achievements.json`, `sources.json`, `awareness.json`, `capsules.json`, `timelines.json`, `salle.html`, `fiche.html`, `frise.html`, `pingu-test.html`, `src/guide-widget.js`, `src/style.css`, `api/guide.js`, `vite.config.js`, `package.json`, les documents de `docs/humanity2046/`.

## Limites connues

- 10 œuvres réelles n’ont pas encore de source dans les données : à documenter par l’équipe recherche.
- Les illustrations `img/*.svg` de `oeuvres.json` sont absentes du dépôt.
- La mémoire « onglet + processus GPU » n’a été mesurée qu’en rendu logiciel (315 Mo au pic) : à mesurer sur une vraie carte graphique avec `--gpu`.
- La qualité de la voix dépend des voix installées (Edge et Chrome sous Windows proposent de bonnes voix françaises). L’environnement de test n’en avait aucune : la narration y a été vérifiée en mode sous-titres.
- Le regard libre (verrouillage du pointeur) peut être bloqué dans certains aperçus intégrés. Le glisser pour regarder fonctionne partout.
#   m u s e e 4 6  
 