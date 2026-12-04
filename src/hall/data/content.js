/**
 * Unified content layer of the 3D museum.
 *
 * Source of truth (never modified, never cached in localStorage):
 *   salles.json   → the rooms (5)        oeuvres.json → the exhibits (25)
 * Linked layers, loaded only when needed (EROOM):
 *   correspondances.json → explicit ids linking oeuvres to the research files + known conflicts
 *   recits/<salle>.json  → visitor-facing French storytelling, one file per room (lazy)
 *   awareness.json       → the "2046 → 2066" wall of each room (lazy, first room visit)
 *   achievements.json + sources.json → sourced research (lazy: Sources step, Archives)
 *
 * Separation of state (Part 12):
 *   persistent source data  → the JSON files above, re-fetched on every page load
 *   active room data        → returned by loadRoom(), owned by the active room, dropped by OUBLI
 *   navigation state        → in main.js (memory only)
 *   performance data        → eroom/memory monitors (sessionStorage for EROOM totals only)
 */

const BASE = import.meta.env.BASE_URL;
const url = (p) => `${BASE}data/${p}`;

/** Presentational identity of each room (colours, layout, capsule shape). Not content. */
export const ROOM_STYLE = {
  sante:     { color: 0xff8fa3, accent: 0xffe0cc, light: 0xffe6d2, fog: 0x160a0d, layout: 'corridor',  atmosphere: 'clinic',      shape: 'pod',     icon: 'helix',   pattern: 0 },
  espace:    { color: 0x8fb4ff, accent: 0xe3ecff, light: 0xbcd2ff, fog: 0x02040c, layout: 'ring',      atmosphere: 'observatory', shape: 'orb',     icon: 'planet',  pattern: 3 },
  climat:    { color: 0x9bd67a, accent: 0xe6ffd2, light: 0xf3f0d8, fog: 0x07120a, layout: 'grove',     atmosphere: 'biosphere',   shape: 'seed',    icon: 'leaf',    pattern: 2 },
  numerique: { color: 0x38d6e8, accent: 0xc8f8ff, light: 0xd6f6ff, fog: 0x020c14, layout: 'corridor',  atmosphere: 'datacenter',  shape: 'crystal', icon: 'chip',    pattern: 1 },
  societe:   { color: 0xffc857, accent: 0xfff0cc, light: 0xffe8c0, fog: 0x140d04, layout: 'hemicycle', atmosphere: 'agora',       shape: 'arch',    icon: 'circle',  pattern: 4 },
};
const FALLBACK_STYLE = ROOM_STYLE.numerique;

export const FUTURE_COLOR = 0xff9a3c; // orange = imagined memory

/** Story steps of an exhibit. The last one shows the original record, unchanged. */
export const STORY_STEPS = [
  { key: 'contexte',   label: 'Contexte' },
  { key: 'probleme',   label: 'Problème' },
  { key: 'decouverte', label: 'Découverte' },
  { key: 'impact',     label: 'Impact' },
  { key: 'cloture',    label: 'Mémoire' },
  { key: 'origine',    label: 'Fiche d’origine' },
];

const TYPE_LABEL = { invention: 'Invention', decouverte: 'Découverte', aventure: 'Aventure' };

const cache = new Map(); // url → Promise<json>. Lives for the page only: a refresh restores everything.
async function getJSON(p) {
  if (!cache.has(p)) {
    cache.set(p, fetch(url(p)).then((r) => {
      if (!r.ok) throw new Error(`${p} : HTTP ${r.status}`);
      return r.json();
    }).catch((e) => { cache.delete(p); throw e; }));
  }
  return cache.get(p);
}

/** Loads what the hall needs: rooms, exhibits (for the frieze and time column), links. */
export async function loadContent() {
  const [salles, oeuvres, liens, capsules] = await Promise.all([
    getJSON('salles.json'), getJSON('oeuvres.json'), getJSON('correspondances.json'), getJSON('capsules.json'),
  ]);
  const report = { missing: [], warnings: [], conflicts: [] };
  const capsuleOf = (sid) => capsules.find((c) => c.id === liens.salle_vers_capsule?.[sid]);

  const required = ['id', 'titre', 'annee', 'salle', 'type', 'epoque', 'resume', 'texte'];
  for (const o of oeuvres) {
    for (const f of required) if (o[f] === undefined || o[f] === '') report.missing.push(`${o.id}.${f}`);
    if (!salles.some((s) => s.id === o.salle)) report.warnings.push(`${o.id} : salle « ${o.salle} » absente de salles.json`);
  }
  for (const [id, l] of Object.entries(liens.oeuvre_vers_recherche || {})) {
    for (const c of l.conflits || []) report.conflicts.push({ id, ...c });
  }

  const rooms = salles.map((s, i) => {
    const exhibits = oeuvres
      .filter((o) => o.salle === s.id)
      .sort((a, b) => a.annee - b.annee || (a.epoque === 'futur') - (b.epoque === 'futur'))
      .map((o, index) => ({
        ...o,
        index,
        isFuture: o.epoque === 'futur',
        year: o.annee,
        title: o.titre,
        typeLabel: TYPE_LABEL[o.type] || o.type,
        research: liens.oeuvre_vers_recherche?.[o.id] || null,
        hasSource: !!liens.oeuvre_vers_recherche?.[o.id],
        recit: null, // filled by loadRoom()
      }));
    const years = exhibits.map((e) => e.annee);
    const cap = capsuleOf(s.id);
    return {
      id: s.id,
      n: String(i + 1).padStart(2, '0'),
      name: s.nom,
      intro: s.intro,
      couleur: s.couleur,
      question: cap?.question || null,
      tagline: cap?.tagline || '',
      capsuleId: cap?.id || null,
      style: ROOM_STYLE[s.id] || FALLBACK_STYLE,
      exhibits,
      realCount: exhibits.filter((e) => !e.isFuture).length,
      futureCount: exhibits.filter((e) => e.isFuture).length,
      yearRange: years.length ? [Math.min(...years), Math.max(...years)] : null,
      loaded: false,
    };
  });

  if (report.missing.length) console.warn('[contenu] champs manquants :', report.missing);
  if (report.warnings.length) console.warn('[contenu] avertissements :', report.warnings);

  return {
    rooms,
    capsules: rooms, // the hall's capsules are the rooms of salles.json
    allExhibits: rooms.flatMap((r) => r.exhibits).sort((a, b) => a.annee - b.annee),
    links: liens,
    report,
  };
}

/**
 * Loads the active data of one room (storytelling + awareness wall). Returns a
 * new object owned by the room: OUBLI drops it when the room is left. The
 * source records in `room.exhibits` are not modified.
 */
export async function loadRoom(room) {
  const [recits, awareness] = await Promise.all([
    getJSON(`recits/${room.id}.json`).catch(() => null),
    getJSON('awareness.json').catch(() => null),
  ]);
  const byId = recits?.oeuvres || {};
  const exhibits = room.exhibits.map((e) => {
    const r = byId[e.id] || null;
    const ex = { ...e, recit: r };
    ex.story = buildStory(ex);
    ex.narration = buildNarration(ex);
    return ex;
  });
  return {
    room,
    exhibits,
    ouverture: recits?.ouverture || room.intro,
    introduction: recits?.introduction || '',
    cloture: recits?.cloture || '',
    awareness: awareness?.[room.capsuleId] || null,
    missingRecit: !recits,
  };
}

function buildStory(ex) {
  const r = ex.recit;
  const t = (k, fallback) => (r && r[k]) || fallback;
  const origine = [
    `Texte d’origine (oeuvres.json) : ${ex.texte}`,
    `Acteurs : ${ex.acteurs || 'non renseignés'}.`,
    `Type : ${ex.typeLabel} · Époque : ${ex.isFuture ? 'futur imaginé' : 'réel'}.`,
    ex.research
      ? `Fiche de recherche liée : ${ex.research.achievement}. Les sources s’affichent ci-dessous.`
      : ex.isFuture ? 'Souvenir imaginé : aucune source historique, par construction.'
        : 'Aucune source n’est encore rattachée à cette œuvre dans les données.',
    ...(ex.research?.conflits || []).map((c) => `Écart entre fichiers (${c.champ}) : ${c.explication}`),
  ].join('\n\n');
  return {
    contexte:   { heading: ex.isFuture ? 'Le décor du souvenir' : 'Ce qui se passait', text: t('contexte', ex.texte) },
    probleme:   { heading: 'Le défi', text: t('probleme', ex.resume) },
    decouverte: { heading: ex.isFuture ? 'Ce qui a été imaginé' : 'Ce qui a été trouvé', text: t('decouverte', ex.texte) },
    impact:     { heading: ex.isFuture ? 'Ce que cela changerait' : 'Ce que cela a changé', text: t('impact', ex.resume) },
    cloture:    { heading: 'Ce que nous en gardons', text: t('cloture', '') || 'Le récit de cette œuvre n’a pas encore été écrit.' },
    origine:    { heading: 'Fiche d’origine, sans réécriture', text: origine },
  };
}

function buildNarration(ex) {
  const head = ex.isFuture
    ? `Souvenir imaginé, ${ex.annee}. ${ex.titre}.`
    : `${ex.annee}. ${ex.titre}.`;
  const steps = STORY_STEPS.filter((s) => s.key !== 'origine');
  return steps.map((s, i) => ({
    step: s.key,
    text: (i === 0 ? `${head} ${ex.recit?.accroche || ''} ` : '') + ex.story[s.key].text,
  }));
}

/** Research layer (68 KB + 24 KB): only fetched when a visitor asks for sources or archives. */
export async function loadResearch() {
  const [a, s] = await Promise.all([getJSON('achievements.json'), getJSON('sources.json')]);
  return { achievements: a.achievements, sourcesById: new Map(s.sources.map((x) => [x.id, x])) };
}

/** Narration for a room's entrance and its closing wall. */
export function roomNarration(active) {
  return [
    { step: 'ouverture', text: `${active.room.name}. ${active.ouverture}` },
    ...(active.introduction ? [{ step: 'introduction', text: active.introduction }] : []),
  ];
}
