# Rapport de tests · Musée 2046

Généré le 2026-12-04 par `tests/visite_complete.py` puis `tests/rapport_md.py`. Toutes les valeurs ci-dessous sont mesurées pendant le test, aucune n’est estimée à la main.

Environnement du test : Chrome sans écran (headless), rendu WebGL **logiciel** (SwiftShader), fenêtre 1280 × 720, site compilé (`npm run build`) servi par `vite preview` avec compression gzip.

## Résultat : 35 / 35 vérifications réussies

| Vérification | Résultat | Détail |
|---|---|---|
| 1 · l’intro démarre et se joue | ✅ |  |
| 2 · arrivée dans le hall après l’intro | ✅ |  |
| 3 · une capsule par salle de salles.json, formes distinctes | ✅ | [{"id": "sante", "n": 5, "shape": "pod"}, {"id": "espace", "n": 5, "shape": "orb"}, {"id": "climat", "n": 5, "shape": "seed"}, {"id": "numerique", "n": 5, "shap |
| 4/5 · salle sante : bonnes œuvres (5) | ✅ |  |
| 6 · vitrine arn-messager : données d’origine intactes + récit | ✅ |  |
| 7 · narration en français (lecture + sous-titres) | ✅ | Sous-titres uniquement (aucune voix disponible) · « Moins d’un an entre l’épidémie et le vaccin, mais quinze ann » |
| 7 · narration pause / reprise / stop | ✅ | paused → playing |
| 4/5 · salle espace : bonnes œuvres (5) | ✅ |  |
| 6 · vitrine ondes-gravitationnelles : données d’origine intactes + récit | ✅ |  |
| 4/5 · salle climat : bonnes œuvres (5) | ✅ |  |
| 6 · vitrine accord-paris : données d’origine intactes + récit | ✅ |  |
| 4/5 · salle numerique : bonnes œuvres (5) | ✅ |  |
| 6 · vitrine raspberry-pi : données d’origine intactes + récit | ✅ |  |
| 4/5 · salle societe : bonnes œuvres (5) | ✅ |  |
| 6 · vitrine cartes-haiti : données d’origine intactes + récit | ✅ |  |
| 8 · Pingu lancé, boucle 3D en pause, hall libéré (OUBLI) | ✅ | [False, 'UNLOADED', False] |
| 8 · Pingu se déplace au clavier | ✅ | matrix(1, 0, 0, 1, 365.2, 676) |
| 9 · retour au musée (boucle relancée une seule fois, DOM du jeu retiré) | ✅ | [True, 0] |
| archives de recherche chargées à la demande | ✅ | 21 fiches |
| 10 · OUBLI : aucun objet GPU accumulé d’un cycle à l’autre | ✅ | {'geometries': 298, 'textures': 24} → {'geometries': 298, 'textures': 24} → {'geometries': 298, 'textures': 24} |
| 13 · pas de fuite du tas JS sur les cycles (écart < 2 Mo) | ✅ | [13.6, 13.3, 14.4] Mo |
| 10 · OUBLI : chaque départ libère géométries et textures | ✅ | [{"world": "room:numerique", "label": "Salle Numérique", "at": "02:41:55", "geometriesFreed": 161, "texturesFreed": 22, "geometries": 163, "materials": 209, "te |
| 12 · EROOM respecté à chaque étape mesurée | ✅ | 33/33 |
| 11 · après rafraîchissement, tout le contenu revient des JSON | ✅ | [25, 5] |
| 11 · aucune donnée de contenu en localStorage | ✅ |  |
| 15 · salle.html s’affiche | ✅ | Plan du musée |
| 15 · salle.html?id=climat s’affiche | ✅ | Climat |
| 15 · fiche.html?id=arn-messager s’affiche | ✅ | Vaccins à ARN messager |
| 15 · frise.html s’affiche | ✅ | Frise 2006 → 2046 |
| 15 · copilote.html s’affiche | ✅ | Comment fonctionne le Guide de 2046 |
| 14 · mobile : visite et vitrine | ✅ |  |
| 14 · mobile : Pingu avec commandes tactiles | ✅ |  |
| 15 · aucune ressource en erreur | ✅ |  |
| 15 · aucune erreur JavaScript | ✅ |  |
| 13 · Red Bull : pic mémoire du processus de l’onglet < 300 Mo | ✅ | pic 122.6 Mo (processus GPU en plus : pic onglet + GPU 314.5 Mo) |

## EROOM · poids de chaque étape de la visite

Règle : `nouveaux octets(n) ≤ nouveaux octets(n-1) × 2/3` **ou** `≤ seuil de 32 Ko`. « Transfert » = octets réellement reçus du réseau pendant l’étape (`transferSize`, en-têtes + corps compressé). Une ressource déjà téléchargée n’est jamais recomptée.

| # | Étape | Transfert | Décompressé | Requêtes | Depuis le cache | Étape précédente | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | Accueil · chargement | 186.7 Ko | 669.6 Ko | 10 | 0 | — | ✅ référence (première page) |
| 2 | Introduction | 0.0 Ko | 0.0 Ko | 0 | 0 | 186.7 Ko | ✅ ≤ seuil de 32.0 Ko |
| 3 | Hall des capsules | 17.3 Ko | 64.0 Ko | 4 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 4 | Salle Santé | 13.1 Ko | 31.6 Ko | 3 | 0 | 17.3 Ko | ✅ ≤ seuil de 32.0 Ko |
| 5 | Vitrine · Vaccins à ARN messager | 23.6 Ko | 89.7 Ko | 2 | 0 | 13.1 Ko | ✅ ≤ seuil de 32.0 Ko |
| 6 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 23.6 Ko | ✅ ≤ seuil de 32.0 Ko |
| 7 | Salle Espace | 2.7 Ko | 5.2 Ko | 1 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 8 | Vitrine · Le jour où l'on entendit l'espace | 0.0 Ko | 0.0 Ko | 0 | 0 | 2.7 Ko | ✅ ≤ seuil de 32.0 Ko |
| 9 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 10 | Salle Climat | 2.7 Ko | 5.3 Ko | 1 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 11 | Vitrine · L'Accord de Paris | 0.0 Ko | 0.0 Ko | 0 | 0 | 2.7 Ko | ✅ ≤ seuil de 32.0 Ko |
| 12 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 13 | Salle Numérique | 2.7 Ko | 5.3 Ko | 1 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 14 | Vitrine · L'ordinateur de la taille d'une carte | 0.0 Ko | 0.0 Ko | 0 | 0 | 2.7 Ko | ✅ ≤ seuil de 32.0 Ko |
| 15 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 16 | Salle Société | 2.4 Ko | 4.8 Ko | 1 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 17 | Vitrine · La carte dessinée par des volontaires | 0.0 Ko | 0.0 Ko | 0 | 0 | 2.4 Ko | ✅ ≤ seuil de 32.0 Ko |
| 18 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 19 | Le monde de Pingu | 5.4 Ko | 30.3 Ko | 2 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 20 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 5.4 Ko | ✅ ≤ seuil de 32.0 Ko |
| 21 | Archives de recherche | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 22 | Salle Santé | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 23 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 24 | Salle Numérique | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 25 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 26 | Salle Santé | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 27 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 28 | Salle Numérique | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 29 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 30 | Salle Santé | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 31 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 32 | Salle Numérique | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |
| 33 | Hall des capsules | 0.0 Ko | 0.0 Ko | 0 | 0 | 0.0 Ko | ✅ ≤ seuil de 32.0 Ko |

### Pages légères (vraies navigations, même onglet)

| Page | Transfert | Verdict |
|---|---|---|
| Accueil · chargement | 2.9 Ko | ✅ ≤ seuil de 32.0 Ko |
| Page salle.html | 19.2 Ko | ✅ ≤ seuil de 32.0 Ko |
| Page salle.html | 13.3 Ko | ✅ ≤ seuil de 32.0 Ko |
| Page fiche.html | 24.5 Ko | ✅ ≤ seuil de 32.0 Ko |
| Page frise.html | 2.1 Ko | ✅ ≤ seuil de 32.0 Ko |
| Page copilote.html | 3.1 Ko | ✅ ≤ seuil de 32.0 Ko |

## Red Bull · mémoire mesurée

Mesures de processus réelles (USS, mémoire propre, via `psutil`) après un passage du ramasse-miettes : « Onglet » = processus de rendu de la page (ce qu’affiche le gestionnaire de tâches de Chrome pour l’onglet) ; « Processus GPU » = processus partagé du navigateur, ici avec une carte graphique **émulée par le processeur** (SwiftShader), qui gonfle fortement cette valeur. « GPU estimé » = somme des allocations faites par l’application (tampons, textures, cibles de rendu).

| Moment | Onglet (Mo) | Tas JS (Mo) | Processus GPU (Mo) | Onglet + GPU (Mo) | GPU estimé app (Mo) |
|---|---|---|---|---|---|
| accueil | 64.8 | 6.1 | 169.2 | 234.0 | 23.3 |
| hall | 99.5 | 11.1 | 185.8 | 285.3 | 34.6 |
| salle sante | 105.9 | 11.2 | 208.7 | 314.5 | 38.4 |
| retour au hall (1) | 121.2 | 11.2 | 167.5 | 288.7 | 19.3 |
| jeu Pingu (3D libérée) | 98.9 | 8.3 | 177.9 | 276.8 | 7.1 |
| hall avant boucle | 122.6 | 12.0 | 176.2 | 298.9 | 19.3 |
| après cycle 1 (santé + numérique) | 120.9 | 13.6 | 182.5 | 303.4 | 19.3 |
| après cycle 2 (santé + numérique) | 122.4 | 13.3 | 184.3 | 306.7 | 19.3 |
| après cycle 3 (santé + numérique) | 122.4 | 14.4 | 186.2 | 308.7 | 19.3 |

Pic mesuré du processus de l’onglet : **122.6 Mo** (objectif < 300 Mo : atteint).  
Pic onglet + processus GPU en rendu logiciel : **314.5 Mo** (au-dessus de 300 Mo). Une page WebGL vide coûte déjà environ 140 Mo dans ce même environnement (28 Mo onglet + 112 Mo processus GPU, mesuré). Avec une vraie carte graphique, refaire la mesure avec `python tests/visite_complete.py --gpu`.


## OUBLI · dernières libérations enregistrées

| Monde quitté | Géométries libérées | Textures libérées | Matériaux | Ressources partagées relâchées |
|---|---|---|---|---|
| Salle Numérique | 161 | 22 | 209 | 1 |
| Hall des capsules | 313 | 40 | 171 | 1 |
| Salle Santé | 173 | 22 | 324 | 1 |
| Hall des capsules | 313 | 40 | 171 | 1 |
| Salle Numérique | 160 | 22 | 209 | 1 |
| Hall des capsules | 313 | 40 | 171 | 1 |

## Erreurs de console

Aucune.
