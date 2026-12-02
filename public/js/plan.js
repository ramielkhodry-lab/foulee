// Programme d'entraînement : calculé à partir de l'historique, jamais stocké.
// L'historique n'est donc jamais réécrit, et une séance manquée décale
// simplement la suite. Les règles sont volontairement simples et explicables.

import { muscuPlan, nextSeance, followingSeance } from './muscu.js';
import { tipsOf, tipsSource, breathingIssue, conseils } from './conseils.js';
import { runBpm } from './cardio.js';
import { unfinished } from './extend.js';

// Le programme se calcule à la volée sur cet horizon (12 semaines) : il n'a pas de fin,
// la fenêtre avance avec les jours.
export const HORIZON = 84;

const W = (min) => ({ kind: 'marche', duration: min * 60 });
const R = (min) => ({ kind: 'course_lente', duration: min * 60 });
const rep = (n, run, walk) => Array.from({ length: n }, (_, i) => (i < n - 1 || walk === 0 ? [R(run), W(walk)] : [R(run)])).flat().filter((s) => s.duration > 0);

// Paliers marche/course jusqu'à 30 min en continu (palier 12), puis course continue
// jusqu'à 1 h (palier 18) pour qui prépare un 10 km.
export const LEVELS = [
  { id: 1, label: '7 × (2 min course + 2 min marche)', main: rep(7, 2, 2) },
  { id: 2, label: '6 × (3 min course + 2 min marche)', main: rep(6, 3, 2) },
  { id: 3, label: '5 × (4 min course + 2 min marche)', main: rep(5, 4, 2) },
  { id: 4, label: '4 × (5 min course + 2 min marche)', main: rep(4, 5, 2) },
  { id: 5, label: '3 × (7 min course + 2 min marche)', main: rep(3, 7, 2) },
  { id: 6, label: '3 × (8 min course + 1 min 30 marche)', main: [R(8), { kind: 'marche', duration: 90 }, R(8), { kind: 'marche', duration: 90 }, R(8)] },
  { id: 7, label: '2 × (10 min course + 2 min marche)', main: rep(2, 10, 2) },
  { id: 8, label: '2 × (12 min course + 2 min marche)', main: rep(2, 12, 2) },
  { id: 9, label: '15 min course, 2 min marche, 10 min course', main: [R(15), W(2), R(10)] },
  { id: 10, label: '20 min de course continue', main: [R(20)] },
  { id: 11, label: '25 min de course continue', main: [R(25)] },
  { id: 12, label: '30 min de course continue', main: [R(30)] },
  { id: 13, label: '35 min de course continue', main: [R(35)] },
  { id: 14, label: '40 min de course continue', main: [R(40)] },
  { id: 15, label: '45 min de course continue', main: [R(45)] },
  { id: 16, label: '50 min de course continue', main: [R(50)] },
  { id: 17, label: '55 min de course continue', main: [R(55)] },
  { id: 18, label: '1 h de course continue', main: [R(60)] },
];

// Réponses du questionnaire de chaque profil (profile.questionnaire). Seules les
// réponses qui changent le programme sont demandées.
export const GOALS_RUN = {
  '30min': { max: 12, label: 'Courir 30 min sans m’arrêter' },
  '5km': { max: 14, label: 'Courir 5 km', detail: 'jusqu’à 40 min de course continue' },
  '10km': { max: 18, label: 'Préparer un 10 km', detail: 'jusqu’à 1 h de course continue' },
};
export const START_RUN = [
  { level: 1, label: 'Je ne cours pas encore, ou 1 à 2 min' },
  { level: 2, label: 'Environ 3 min' },
  { level: 4, label: 'Environ 5 min' },
  { level: 7, label: 'Environ 10 min' },
  { level: 10, label: 'Environ 20 min' },
  { level: 12, label: '30 min ou plus' },
];
export const GOALS_SWIM = [500, 1000, 1500, 2000]; // mètres par séance
export const START_SWIM = [
  { longueurs: 8, label: 'Moins de 10 longueurs' },
  { longueurs: 16, label: '10 à 20 longueurs' },
  { longueurs: 24, label: '20 à 30 longueurs' },
  { longueurs: 32, label: 'Plus de 30 longueurs' },
];
export const SPORTS = ['course', 'natation', 'muscu'];
// Sans questionnaire : le programme d'origine, course + natation.
const DEFAULT_SPORTS = ['course', 'natation'];

// Options du programme tirées du questionnaire. Sans questionnaire : réglages d'origine
// (course + natation, palier 12 maximum, 16 longueurs pour commencer, 60 au plus).
export function planOptions(q, settings = {}) {
  const sports = q?.sports?.length ? q.sports : DEFAULT_SPORTS;
  const bassin = q?.bassin || 25;
  return {
    sports,
    maxLevel: GOALS_RUN[q?.objectifCourse]?.max ?? 12,
    startLevel: q?.niveauCourse || 1,
    startNote: q?.niveauCourse ? 'D’après ton questionnaire' : null,
    bassin,
    startLongueurs: q?.niveauNatation || 16,
    maxLongueurs: q?.objectifNatation ? Math.max(4, Math.round(q.objectifNatation / bassin)) : 60,
    joursCourse: sports.includes('course') ? (q?.joursCourse ?? settings.joursCourse ?? [1, 5]) : [],
    joursNatation: sports.includes('natation') ? (q?.joursNatation ?? settings.joursNatation ?? [3]) : [],
    joursMuscu: sports.includes('muscu') ? (q?.joursMuscu ?? []) : [],
    palierChoix: settings.palierChoix || null,
    palierManuel: settings.palierManuel || null,
    natationChoix: settings.natationChoix || null,
    natationManuel: settings.natationManuel || null,
    decalages: settings.decalages || [],
  };
}

export function levelSteps(levelId) {
  const lvl = LEVELS[Math.min(Math.max(levelId, 1), LEVELS.length) - 1];
  return [{ kind: 'echauffement', duration: 300 }, ...lvl.main, { kind: 'recuperation', duration: 300 }];
}

const dateOnly = (d) => String(d).slice(0, 10);
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('sv-SE');
};
const weekday = (iso) => new Date(`${iso}T12:00:00`).getDay(); // 0 = dimanche
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const hasPain = (h) => Boolean(h.douleur && h.douleur.trim());

// Palier de la prochaine course et la raison, à partir des courses passées.
// - difficulté 5 ou douleur : on redescend d'un palier ;
// - difficulté 4 : on refait le même ;
// - difficulté 1-2 : on monte ;
// - difficulté 3 ou non notée : on monte après deux séances réussies au même palier.
// Palier d'une course : enregistré par l'app, ou déduit d'un déroulé saisi à la main
// comme « 6 × (3 min course + 2 min marche) ».
export function runLevel(h) {
  if (h.level) return h.level;
  const m = /(\d+)\s*[×x]\s*\(\s*(\d+)\s*min\s*(?:de\s*)?course/i.exec(h.structure || h.sessionName || '');
  if (!m) return null;
  const found = LEVELS.find((l) => l.label.startsWith(`${m[1]} × (${m[2]} min course`));
  return found ? found.id : null;
}

// Cardio de la montre (s'il a été mesuré) : la dernière course comparée à la précédente au
// même palier, en course si les phases sont connues, sinon en moyenne. Écart en bpm, ou null.
export const CARDIO_HAUSSE = 8; // bpm : au-delà des variations d'un jour à l'autre
export function cardioDelta(runs) {
  const last = runs.at(-1);
  if (!last || !runBpm(last)) return null;
  const prev = runs.slice(0, -1).reverse().find((h) => h.level === last.level && runBpm(h));
  if (!prev) return null;
  const both = last.cardio.course && prev.cardio.course;
  const cur = both ? last.cardio.course : last.cardio.avg;
  const before = both ? prev.cardio.course : prev.cardio.avg;
  return { cur, before, delta: cur - before, what: both ? 'en course' : 'moyen' };
}
const cardioBonus = (c) => (c && c.delta <= -3 ? ` Cardio ${c.what} en baisse à palier égal (${c.cur} bpm contre ${c.before}) : tu progresses.` : '');

// Course refaite (« Refaire cette séance ») à un palier plus bas que la dernière course du
// programme : elle compte dans l'historique, mais ne fait pas redescendre le programme,
// sauf douleur ou difficulté 5. Au même palier ou plus haut, elle compte comme les autres.
function keepReplay(h, i, runs) {
  if (!h.refaite || hasPain(h) || h.difficulte === 5) return true;
  const ref = runs.slice(0, i).reverse().find((x) => !x.refaite);
  return !ref || h.level >= ref.level;
}

// --- Reprise après des séances manquées -----------------------------------------
// Séances prévues d'un sport non faites depuis la dernière (jours habituels de ce sport, hors
// séances remplacées par une autre activité). Dès 2 manquées, la prochaine séance de ce sport
// baisse d'office, avec un bouton « Garder mon objectif » ; dès 4, elle baisse davantage.
// Course : 1 puis 2 paliers de moins que la dernière course.
// Natation : 80 % puis 65 % des longueurs de la dernière séance.
// Le compte s'arrête au jour de la séance prévue (opts.today) ; sans opts.today, rien.
export const PAUSE_SEUILS = [2, 4];
export const PAUSE_COURSE = [1, 2];
export const PAUSE_NATATION = [0.8, 0.65];
const pauseRank = (n) => PAUSE_SEUILS.filter((x) => n >= x).length - 1; // -1 = pas de baisse

// Séance déplacée (settings.decalages) : son jour d'origine ne compte pas ; seul son nouveau
// jour compte, s'il est passé sans qu'elle soit faite.
export function pauseOf(history, sport, today, jours = [], decalages = []) {
  if (!today || !jours?.length) return null;
  const mine = history.filter((h) => (h.sport || 'course') === sport && dateOnly(h.date) < today);
  const last = mine.sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1);
  if (!last) return null;
  const remplacees = new Set(history.filter((h) => h.sport === 'autre' && h.remplace === sport).map((h) => dateOnly(h.date)));
  const depuis = dateOnly(last.date);
  const moves = uniqueMoves(decalages).filter((m) => m.sport === sport);
  const sortis = new Set(moves.map((m) => m.from));
  const prevus = new Set(moves.map((m) => m.to));
  let manquees = 0;
  for (let d = addDays(depuis, 1); d < today; d = addDays(d, 1)) {
    const prevu = (jours.includes(weekday(d)) && !sortis.has(d)) || prevus.has(d);
    if (prevu && !remplacees.has(d)) manquees++;
  }
  const rank = pauseRank(manquees);
  return rank < 0 ? null : { manquees, rank, jours: daysBetween(depuis, today), key: `pause:${last.id || depuis}`, depuis };
}
const manqueesLabel = (p) => `${p.manquees} séances manquées`;

export function nextRunLevel(history, opts = {}) {
  const res = runRules(history, opts);
  if (res.manuel || !opts.today) return res;
  const max = opts.maxLevel ?? 12;
  const p = pauseOf(history, 'course', opts.today, opts.joursCourse, opts.decalages);
  const lastLevel = levelRuns(history).at(-1)?.level;
  if (!p || !lastLevel) return res;
  const to = Math.max(1, Math.min(max, lastLevel - PAUSE_COURSE[p.rank]));
  if (to >= res.level) return res;
  const why = `${manqueesLabel(p)} en course`;
  const ask = { key: p.key, from: res.level, to, why, pause: p.manquees };
  const c = opts.palierChoix?.key === ask.key ? opts.palierChoix.choix : null;
  if (c === 'maintenir') return { ...res, reason: `Tu as choisi de garder le palier ${res.level} malgré ${why}.`, ask: { ...ask, choix: c } };
  return { ...res, level: to, reason: `Reprise après ${why} : palier ${to}, ${lastLevel - to} de moins que ta dernière course.`, ask: { ...ask, choix: c } };
}

// Courses à palier connu, dans l'ordre, sans les courses refaites plus bas.
const levelRuns = (history) => history
  .map((h) => ((h.sport || 'course') === 'course' && !h.level && runLevel(h) ? { ...h, level: runLevel(h) } : h))
  .filter((h) => (h.sport || 'course') === 'course' && h.level)
  .sort((a, b) => String(a.date).localeCompare(String(b.date)))
  .filter(keepReplay);

function runRules(history, opts = {}) {
  const max = opts.maxLevel ?? 12;
  const start = Math.min(max, opts.startLevel ?? 1);
  const runs = levelRuns(history);
  // Palier choisi par le coureur (Programme, ou après un test) : il vaut pour la prochaine course ;
  // dès qu'une course du programme est faite après ce choix, les règles repartent de celle-ci.
  const m = opts.palierManuel;
  if (m?.level && !runs.some((h) => String(h.date) > String(m.at))) {
    const level = Math.min(max, Math.max(1, m.level));
    return { level, reason: `Palier ${level} choisi ${m.coach ? 'avec le coach' : `par toi${m.test ? ' après ton test' : ''}`}. Ensuite, le programme repart de ton bilan.`, manuel: true };
  }
  if (runs.length === 0) {
    if (start > 1) return { level: start, reason: `${opts.startNote || 'Point de départ'} : ${LEVELS[start - 1].label}.` };
    return { level: 1, reason: 'Premier palier : alterner 2 min de course et 2 min de marche.' };
  }
  const last = runs.at(-1);
  const incomplete = unfinished(last);
  if (hasPain(last) || last.difficulte === 5) {
    const down = Math.min(max, Math.max(1, last.level - 1));
    const why = hasPain(last) ? `douleur notée (${last.douleur.trim()})` : 'séance notée très dure';
    if (down >= last.level) return { level: down, reason: `Ta dernière course était ${hasPain(last) ? 'douloureuse' : 'très dure'} : on garde ce palier.` };
    // Une baisse n'est jamais imposée : la séance du jour demande « OK ou maintenir ? »
    // (réponse dans settings.palierChoix, liée à cette course précise).
    const ask = { key: String(last.id || last.date), from: last.level, to: down, why };
    const c = opts.palierChoix?.key === ask.key ? opts.palierChoix.choix : null;
    if (c === 'maintenir') return { level: Math.min(max, last.level), reason: `Tu as choisi de maintenir le palier ${last.level} malgré la ${why}.`, ask: { ...ask, choix: c } };
    return { level: down, reason: `Ta dernière course était ${hasPain(last) ? 'douloureuse' : 'très dure'} : on redescend d'un palier.`, ask: { ...ask, choix: c } };
  }
  if (last.difficulte === 4 || incomplete) {
    return { level: Math.min(max, last.level), reason: incomplete ? "Tu n'as pas fini la dernière séance : on refait le même palier." : 'Dernière course dure : on consolide le même palier.' };
  }
  if (last.essoufflement === 5 || last.fatigue === 5) {
    return { level: Math.min(max, last.level), reason: `Tu étais ${last.fatigue === 5 ? 'épuisé' : 'à bout de souffle'} : on consolide le même palier.` };
  }
  // Le cardio ne fait jamais monter ni descendre : il retient seulement une montée de palier
  // quand le cœur a nettement plus travaillé que la dernière fois pour le même effort.
  const hr = cardioDelta(runs);
  if (hr && hr.delta >= CARDIO_HAUSSE && last.level < max) {
    return { level: Math.min(max, last.level), reason: `Cardio ${hr.what} plus haut que la dernière fois à ce palier (${hr.cur} bpm contre ${hr.before}) : on consolide avant de monter.` };
  }
  if (last.difficulte && last.difficulte <= 2) {
    if (last.level >= max) return { level: max, reason: 'Objectif atteint : on garde ce palier.' };
    return { level: Math.min(max, last.level + 1), reason: `Dernière course facile : on passe au palier suivant.${cardioBonus(hr)}` };
  }
  // Répétition ajoutée et finie, séance notée moyenne (3) sans fatigue forte : elle vaut la
  // deuxième séance de validation. Un seul palier de plus, jamais davantage.
  if (last.extraFaites > 0 && last.difficulte === 3 && !(last.fatigue >= 4) && !(last.essoufflement >= 4) && last.level < max) {
    return { level: last.level + 1, reason: `Tu as ajouté ${last.extraFaites} répétition${last.extraFaites > 1 ? 's' : ''} et noté la séance correcte : on passe au palier suivant.${cardioBonus(hr)}` };
  }
  const sameLevel = [];
  for (let i = runs.length - 1; i >= 0 && runs[i].level === last.level; i--) sameLevel.push(runs[i]);
  if (last.level >= max) return { level: max, reason: 'Objectif atteint : on garde ce palier.' };
  if (sameLevel.length >= 2) {
    return { level: Math.min(max, last.level + 1), reason: `Deux séances réussies à ce palier : on passe au suivant.${cardioBonus(hr)}` };
  }
  return {
    level: Math.min(max, last.level),
    reason: last.difficulte ? 'Séance correcte : on la refait une fois pour la consolider.' : "Tu n'as pas noté la difficulté : on consolide ce palier une fois avant de monter.",
  };
}

// Durée (s) de la plus longue course d'un palier.
export const runBlockSec = (id) => Math.max(...LEVELS[id - 1].main.filter((s) => s.kind !== 'marche').map((s) => s.duration));

// Palier qui correspond à un test « 5 courses au max ». Un palier répète sa course plusieurs
// fois : on prend la durée tenue sur au moins 3 blocs (la 3e plus longue ; moins de 3 blocs :
// la plus courte), et le plus haut palier dont la course ne dépasse pas cette durée.
// null si le test ne permet rien de dire (aucun bloc).
export function palierPourTest(blocs, max = LEVELS.length) {
  const secs = (blocs || []).map((b) => b.sec).filter((x) => x > 0).sort((a, b) => b - a);
  if (!secs.length) return null;
  const ref = secs[Math.min(2, secs.length - 1)];
  let level = 1;
  for (let id = 1; id <= Math.min(max, LEVELS.length); id++) if (runBlockSec(id) <= ref) level = id;
  return { level, refSec: ref, fois: Math.min(3, secs.length) };
}

// Les 2 derniers tests : palier proposé seulement s'ils sont 2 (le plus bas des deux, pour ne
// pas sauter sur un bon jour). Avec un seul test : son palier, à confirmer.
export function palierDesTests(history, max = LEVELS.length) {
  const tests = history.filter((h) => h.libre && h.blocs?.length).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-2);
  const res = tests.map((h) => palierPourTest(h.blocs, max)).filter(Boolean);
  if (!res.length) return null;
  return { level: Math.min(...res.map((r) => r.level)), confirme: res.length >= 2, levels: res.map((r) => r.level), lastId: tests.at(-1).id };
}

// --- Natation par paliers ------------------------------------------------------
// Palier N = N × 100 m (4 longueurs en bassin de 25 m). Comme pour la course, on ne monte que
// d'un palier à la fois, et seulement :
// - après 2 séances de suite au même palier, objectif atteint, sans difficulté forte ;
// - ou après une séance notée facile (1-2).
// Nager bien plus que prévu un jour ne fait jamais sauter de palier.
// - douleur ou difficulté 5 : un palier de moins ;
// - difficulté 4, ou essoufflement et fatigue à 4 ou plus, ou objectif pas atteint : même palier.
// Objectif de chaque séance : swim.palier (enregistré depuis cette version). Sans lui (séances
// plus anciennes), l'objectif qu'avait donné l'ancienne règle : longueurs précédentes + 2.
// Volume choisi (avec le coach) : settings.natationManuel { longueurs, at }, valable jusqu'à
// la prochaine séance de natation faite après `at`. Puis reprise après une pause (voir pauseOf).
export const SWIM_PAS_M = 100;
export const palierLongueurs = (p, bassin = 25) => Math.max(1, Math.round((p * SWIM_PAS_M) / (bassin || 25)));
// Plus haut palier entièrement nagé avec ces longueurs (0 si moins que le palier 1).
export function swimPalierOf(longueurs, bassin = 25) {
  let p = 0;
  while (p < 200 && palierLongueurs(p + 1, bassin) <= longueurs) p++;
  return p;
}
export const swimMaxPalier = (maxLongueurs = 60, bassin = 25) => Math.max(1, swimPalierOf(maxLongueurs, bassin));

const swimsOf = (history) => history.filter((h) => h.sport === 'natation' && h.swim?.longueurs).sort((a, b) => String(a.date).localeCompare(String(b.date)));
const bassinOf = (h, opts) => h?.swim?.bassinM || opts.bassin || 25;

// Palier visé par la séance swims[i].
export function swimTarget(swims, i, opts = {}) {
  const h = swims[i];
  const b = bassinOf(h, opts);
  if (h.swim.palier > 0) return h.swim.palier;
  if (h.swim.objectif > 0) return Math.max(1, swimPalierOf(h.swim.objectif, b));
  // Séance enregistrée avant les paliers : l'objectif que donnait l'ancienne règle d'après la
  // séance précédente ; pour la toute première, ce qui a été nagé.
  const prev = swims[i - 1];
  return Math.max(1, swimPalierOf(prev ? ancienneRegle(prev, opts.maxLongueurs ?? 60) : h.swim.longueurs, b));
}
function ancienneRegle(h, cap) {
  const n = h.swim.longueurs;
  if (hasPain(h) || h.difficulte === 5) return Math.min(cap, Math.max(4, n - 2));
  if (hardSwim(h)) return Math.min(cap, n);
  return Math.min(cap, n + 2);
}

const swimOut = (palier, bassin, max, reason, extra = {}) => {
  const longueurs = palierLongueurs(palier, bassin);
  return { longueurs, palier, max, bassin, distance: longueurs * bassin, reason, ...extra };
};
const lgTxt = (p, b) => `${palierLongueurs(p, b)} longueurs`;
const hardSwim = (h) => h.difficulte === 4 || ((h.essoufflement || 0) >= 4 && (h.fatigue || 0) >= 4);

export function nextSwim(history, opts = {}) {
  const cap = opts.maxLongueurs ?? 60;
  const m = opts.natationManuel;
  if (m?.longueurs && !history.some((h) => h.sport === 'natation' && String(h.date) > String(m.at))) {
    const longueurs = Math.min(cap, Math.max(4, Math.round(m.longueurs)));
    const bassin = history.filter((h) => h.sport === 'natation' && h.swim?.bassinM).at(-1)?.swim.bassinM || opts.bassin || 25;
    return { longueurs, palier: Math.max(1, swimPalierOf(longueurs, bassin)), max: swimMaxPalier(cap, bassin), bassin, distance: longueurs * bassin, reason: `${longueurs} longueurs, choisi avec le coach. Ensuite, le programme repart de ton bilan.`, manuel: true };
  }
  const res = swimRules(history, opts);
  const p = pauseOf(history, 'natation', opts.today, opts.joursNatation, opts.decalages);
  const lastSwim = swimsOf(history).at(-1);
  const n = lastSwim?.swim.longueurs;
  if (!p || !n) return res;
  // Reprise : 80 % puis 65 % de la distance de la dernière séance, arrondi au palier le plus proche.
  const toP = Math.min(res.max, Math.max(1, Math.round((n * bassinOf(lastSwim, opts) * PAUSE_NATATION[p.rank]) / SWIM_PAS_M)));
  const to = palierLongueurs(toP, res.bassin);
  if (to >= res.longueurs) return res;
  const why = `${manqueesLabel(p)} en natation`;
  const ask = { key: p.key, from: res.longueurs, to, fromPalier: res.palier, toPalier: toP, why, pause: p.manquees, last: n };
  const c = opts.natationChoix?.key === ask.key ? opts.natationChoix.choix : null;
  if (c === 'maintenir') return { ...res, reason: `Tu as choisi de garder le palier ${res.palier} (${res.longueurs} longueurs) malgré ${why}.`, ask: { ...ask, choix: c } };
  return { ...swimOut(toP, res.bassin, res.max, `Reprise après ${why} : palier ${toP}, ${to} longueurs, environ ${Math.round(PAUSE_NATATION[p.rank] * 100)} % de ta dernière séance (${n}).`), ask: { ...ask, choix: c } };
}

function swimRules(history, opts = {}) {
  const cap = opts.maxLongueurs ?? 60;
  const swims = swimsOf(history);
  const last = swims.at(-1);
  const bassin = bassinOf(last, opts);
  const max = swimMaxPalier(cap, bassin);
  if (!last) {
    const p = Math.min(max, Math.max(1, swimPalierOf(Math.min(cap, opts.startLongueurs ?? 16), bassin)));
    return swimOut(p, bassin, max, `Première séance : palier ${p}, ${lgTxt(p, bassin)}, à ton rythme, avec des pauses.`);
  }
  const i = swims.length - 1;
  const t = Math.min(max, swimTarget(swims, i, opts));
  const n = last.swim.longueurs;
  const fait = swimPalierOf(n, bassin);
  const plus = fait > t ? ` Tu en as fait ${n} : bien, mais un bon jour ne fait pas sauter de palier.` : '';
  if (hasPain(last) || last.difficulte === 5) {
    const p = Math.max(1, Math.min(t - 1, fait));
    return swimOut(p, bassin, max, `Dernière séance ${hasPain(last) ? 'douloureuse' : 'très dure'} (${n} longueurs) : on redescend au palier ${p}, ${lgTxt(p, bassin)}.`);
  }
  if (hardSwim(last)) return swimOut(t, bassin, max, `Dernière séance dure (${n} longueurs) : on garde le palier ${t}, ${lgTxt(t, bassin)}, avec plus de pauses.`);
  if (fait < t) return swimOut(t, bassin, max, `Objectif pas atteint la dernière fois (${n} longueurs sur ${palierLongueurs(t, bassin)}) : on garde le palier ${t}.`);
  if (t >= max) return swimOut(max, bassin, max, `Objectif atteint : palier ${max}, ${lgTxt(max, bassin)}, on garde ce volume.`);
  if (last.difficulte && last.difficulte <= 2) {
    return swimOut(t + 1, bassin, max, `Dernière séance facile : palier ${t + 1}, ${lgTxt(t + 1, bassin)}. Un seul palier à la fois.`);
  }
  const prev = swims[i - 1];
  const prevOk = prev && swimTarget(swims, i - 1, opts) === t && swimPalierOf(prev.swim.longueurs, bassinOf(prev, opts)) >= t && !hasPain(prev) && prev.difficulte !== 5 && !hardSwim(prev);
  if (prevOk) return swimOut(t + 1, bassin, max, `Deux séances réussies au palier ${t} : on passe au palier ${t + 1}, ${lgTxt(t + 1, bassin)}.`);
  return swimOut(t, bassin, max, `${last.difficulte ? 'Objectif atteint' : 'Objectif atteint (difficulté non notée)'} : on refait le palier ${t}, ${lgTxt(t, bassin)}, une fois pour le consolider avant de monter.${plus}`);
}

// Objectif à enregistrer avec une séance de natation : le palier prévu ce jour-là.
export function swimObjectif(history, settings, q, date) {
  const day = dateOnly(date);
  const before = history.filter((h) => dateOnly(h.date) < day || (dateOnly(h.date) === day && String(h.date) < String(date)));
  const r = nextSwim(before, { ...planOptions(q, settings), today: day });
  return { objectif: r.longueurs, palier: r.palier };
}

// focus 'respiration' : la gêne notée au dernier bilan remplace le premier bloc par un éducatif.
function swimPlan(longueurs, focus = null) {
  const echauf = 4;
  const retour = 2;
  const educ = focus === 'respiration' && longueurs >= 14 ? 4 : 0;
  const corps = Math.max(0, longueurs - echauf - retour - educ);
  const blocs = Math.floor(corps / 4);
  const reste = corps - blocs * 4;
  return [
    `Échauffement : ${echauf} longueurs tranquilles (brasse ou dos).`,
    educ ? `Respiration : ${educ} longueurs de crawl lent. Souffle toutes tes bulles sous l’eau, tourne la tête pour inspirer tous les 2 mouvements de bras ; arrête-toi au bord dès que tu bois la tasse.` : '',
    blocs ? `${blocs} bloc${blocs > 1 ? 's' : ''} de 4 longueurs : 1 crawl + 1 brasse + 1 crawl + 1 dos, 30 s de pause entre les blocs.` : '',
    reste ? `${reste} longueur${reste > 1 ? 's' : ''} de brasse.` : '',
    `Retour au calme : ${retour} longueurs de dos.`,
    'En crawl : souffle dans l’eau par le nez et la bouche, tourne la tête pour inspirer, sans relever le front.',
  ].filter(Boolean);
}

// Autre activité faite à la place d'une séance prévue (sport 'autre', champ `remplace`) :
// la séance n'est ni sautée ni rattrapée en double. Elle passe au premier jour libre
// précédé d'un jour sans effort, sauf si le jour habituel de ce sport arrive avant : la séance
// prévue ce jour-là la remplace, au même niveau. Un report non fait à sa date est abandonné.
export function reports(history, opts, from) {
  const jours = { course: opts.joursCourse, natation: opts.joursNatation, muscu: opts.joursMuscu };
  const sportAt = (date) => SPORTS.find((sp) => jours[sp].includes(weekday(date))) || null;
  const busy = new Set(history.map((h) => dateOnly(h.date)));
  const out = [];
  for (const sport of SPORTS) {
    if (!jours[sport].length) continue;
    const swap = history.filter((h) => h.sport === 'autre' && h.remplace === sport).sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1);
    if (!swap) continue;
    const day = dateOnly(swap.date);
    if (addDays(day, 14) < from) continue; // trop ancien
    if (history.some((h) => (h.sport || 'course') === sport && dateOnly(h.date) > day)) continue; // déjà refaite
    let date = null;
    for (let i = 1; i <= 7; i++) {
      const d = addDays(day, i);
      const at = sportAt(d);
      if (at === sport) break; // le jour habituel arrive d'abord
      if (at || busy.has(d)) continue;
      const prev = addDays(d, -1);
      if (prev === day || sportAt(prev) || busy.has(prev) || out.some((r) => r.date === prev)) continue; // pas de jour de repos avant
      date = d;
      break;
    }
    if (date && date < from) continue; // jour du report passé : pas de rattrapage
    out.push({ sport, from: day, activite: swap.activite || 'autre activité', date });
  }
  return out;
}

const SPORT_NOUN = { course: 'Course', natation: 'Natation', muscu: 'Muscu' };
const shortDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const reportNote = (r) => `${SPORT_NOUN[r.sport]} du ${shortDay(r.from)} remplacée par : ${r.activite.toLowerCase()}. ${r.date ? 'Décalée ici, après un jour de repos.' : 'Pas de rattrapage : elle reprend ici, au même niveau.'}`;

// Séances prévues de `from` (inclus) sur `days` jours, selon le questionnaire `q`.
// Jours de la semaine : 0 = dimanche.
export function upcoming(history, settings, from, days = 14, q = null) {
  const opts = planOptions(q, settings);
  const { joursCourse, joursNatation, joursMuscu } = opts;
  let seance = joursMuscu.length ? nextSeance(history, joursMuscu.length) : null;
  const firstMuscu = { reason: null };
  const done = new Set(history.map((h) => `${dateOnly(h.date)}|${h.sport === 'autre' ? h.remplace : h.sport || 'course'}`));
  const moved = reports(history, opts, from);
  const extra = Object.fromEntries(moved.filter((r) => r.date).map((r) => [r.date, r.sport]));
  // Séances décalées à la main (settings.decalages) : retirées de leur jour, posées sur le nouveau.
  const moves = activeMoves(settings.decalages, history, from);
  const movedOut = new Set(moves.map((m) => `${m.from}|${m.sport}`));
  // Plusieurs séances peuvent arriver le même jour (deux séances le même jour, voulu).
  const movedIn = Object.fromEntries(moves.map((m) => [`${m.to}|${m.sport}`, m]));
  const hasMoveIn = new Set(moves.map((m) => m.to));
  const isDay = (sport, jours, date, wd) => (movedIn[`${date}|${sport}`]
    || (jours.includes(wd) && !movedOut.has(`${date}|${sport}`)) || extra[date] === sport) && !done.has(`${date}|${sport}`);
  const moveNote = (date, sport, reason) => {
    const m = movedIn[`${date}|${sport}`];
    return m ? `Décalée du ${shortDay(m.from)} à ta demande. ${reason || ''}`.trim() : reason;
  };
  const movedTag = (date, sport) => (movedIn[`${date}|${sport}`] ? { moved: { from: movedIn[`${date}|${sport}`].from } } : {});
  // Note de report sur la première séance du sport remplacé.
  const notes = Object.fromEntries(moved.map((r) => [r.sport, reportNote(r)]));
  const takeNote = (sport, reason) => { const n = notes[sport]; delete notes[sport]; return n ? `${n} ${reason || ''}`.trim() : reason; };
  const lastRun = history.filter((h) => (h.sport || 'course') === 'course').map((h) => dateOnly(h.date)).sort().at(-1);
  // Séances manquées comptées jusqu'au jour de la séance : recalcul à la première du sport.
  let run = nextRunLevel(history, { ...opts, today: from });
  let swim = nextSwim(history, { ...opts, today: from });
  let runDated = false;
  let swimDated = false;
  const out = [];
  let runPlaced = lastRun || null;
  let level = run.level;
  let reason = run.reason;
  let swimLongueurs = swim.longueurs;
  let swimReason = swim.reason;
  // Conseils du dernier bilan de chaque sport, affichés sur la prochaine séance de ce sport.
  const lastOf = (sport) => history.filter((h) => (h.sport || 'course') === sport).sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1);
  const tips = Object.fromEntries(['course', 'natation', 'muscu'].map((sp) => [sp, { tips: tipsOf(lastOf(sp)), tipsSource: tipsSource(lastOf(sp)) }]));
  const takeTips = (sport) => { const t = tips[sport]; tips[sport] = { tips: [] }; return t; };
  const swimFocus = breathingIssue(lastOf('natation')) ? 'respiration' : null;
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const wd = weekday(date);
    // Un jour = une séance, sauf si une séance y a été déplacée : alors toutes celles du jour.
    const many = hasMoveIn.has(date);
    const before = out.length;
    const free = () => many || out.length === before;
    if (isDay('course', joursCourse, date, wd)) {
      // Au moins un jour de repos entre deux courses.
      if (runPlaced && daysBetween(runPlaced, date) < 2) {
        out.push({ date, sport: 'repos', reason: 'Course prévue décalée : il faut un jour de repos entre deux courses.' });
      } else {
        if (!runDated) {
          runDated = true;
          if (date !== from) { run = nextRunLevel(history, { ...opts, today: date }); level = run.level; reason = run.reason; }
        }
        const lvl = LEVELS[level - 1];
        out.push({ date, sport: 'course', level, max: opts.maxLevel, title: lvl.label, steps: levelSteps(level), reason: moveNote(date, 'course', takeNote('course', reason)), ...takeTips('course'), ...movedTag(date, 'course'), ...(run.ask && !out.some((x) => x.sport === 'course') ? { ask: run.ask } : {}) });
        runPlaced = date;
        // Hypothèse pour les séances suivantes : la séance se passe bien (difficulté 3).
        reason = 'Prévu si la séance précédente se passe bien. Recalculé après ton bilan.';
        const sim = [...history, { sport: 'course', date, level, difficulte: 3 }];
        level = nextRunLevel(sim, opts).level;
        history = sim;
      }
    }
    if (free() && isDay('natation', joursNatation, date, wd)) {
      if (!swimDated) {
        swimDated = true;
        if (date !== from) { swim = nextSwim(history, { ...opts, today: date }); swimLongueurs = swim.longueurs; swimReason = swim.reason; }
      }
      out.push({ date, sport: 'natation', longueurs: swimLongueurs, palier: swim.palier, maxPalier: swim.max, bassin: swim.bassin, distance: swimLongueurs * swim.bassin, plan: swimPlan(swimLongueurs, swimFocus), focus: swimFocus, reason: moveNote(date, 'natation', takeNote('natation', swimReason)), ...takeTips('natation'), ...movedTag(date, 'natation'), ...(swim.ask && !out.some((x) => x.sport === 'natation') ? { ask: swim.ask } : {}) });
      // Hypothèse pour les suivantes : objectif atteint, difficulté 3 (une montée toutes les 2 séances).
      const simSwim = [...history, { sport: 'natation', date: `${date}T23:59`, swim: { longueurs: swimLongueurs, bassinM: swim.bassin, palier: swim.palier }, difficulte: 3 }];
      history = simSwim;
      swim = nextSwim(simSwim, opts);
      swimLongueurs = swim.longueurs;
      swimReason = 'Prévu si la séance précédente se passe bien. Recalculé après ton bilan.';
    }
    if (free() && isDay('muscu', joursMuscu, date, wd)) {
      const m = muscuPlan(seance, history, q || {}, settings.muscuChoix || {}, settings.materiel, settings.coach);
      out.push({ date, sport: 'muscu', ...m, reason: moveNote(date, 'muscu', takeNote('muscu', firstMuscu.reason ?? m.reason)), ...takeTips('muscu'), ...movedTag(date, 'muscu') });
      firstMuscu.reason = 'Charges recalculées après chaque séance notée.';
      seance = followingSeance(seance, joursMuscu.length);
    }
    if (out.length === before) {
      const m = moves.find((x) => x.from === date && !done.has(`${date}|${x.sport}`));
      if (m) out.push({ date, sport: 'repos', reason: `${SPORT_NOUN[m.sport]} décalée au ${shortDay(m.to)}.` });
    }
  }
  return out;
}

// Décalages encore utiles : pas annulés par une séance faite, nouveau jour pas encore passé.
// Un seul par sport et par jour d'origine (le dernier choisi).
// Un décalage par sport et par jour d'origine : le dernier choisi.
function uniqueMoves(list = []) {
  const byKey = new Map();
  for (const m of list || []) {
    if (!m?.sport || !m.from || !m.to || m.from === m.to) continue;
    byKey.set(`${m.from}|${m.sport}`, m);
  }
  return [...byKey.values()];
}

export function activeMoves(list = [], history = [], from) {
  const done = new Set(history.map((h) => `${dateOnly(h.date)}|${h.sport === 'autre' ? h.remplace : h.sport || 'course'}`));
  const seen = new Set();
  return uniqueMoves(list).filter((m) => {
    const k = `${m.to}|${m.sport}`;
    if (m.to < from || done.has(`${m.from}|${m.sport}`) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Jours où une séance prévue peut aller (avancer ou décaler), de `from` à 7 jours après elle :
// un jour sans autre séance ni séance déjà faite, et qui ne fait sauter aucune séance du même
// sport (pour la course : un jour de repos avant et après). Rend [{ date, decalages }].
export function moveOptions(history, settings, from, q, p) {
  const list = settings.decalages || [];
  const orig = p.moved?.from || p.date;
  const others = list.filter((m) => !(m.from === orig && m.sport === p.sport));
  const base = { ...settings, decalages: others };
  const count = (plan) => plan.filter((x) => x.sport === p.sport).length;
  const basePlan = upcoming(history, base, from, HORIZON, q);
  const ref = count(basePlan);
  const busy = new Set(history.map((h) => dateOnly(h.date)));
  const out = [];
  const last = addDays(p.date > orig ? p.date : orig, 7);
  for (let d = from; d <= last; d = addDays(d, 1)) {
    if (d === p.date || busy.has(d)) continue;
    const decalages = d === orig ? others : [...others, { sport: p.sport, from: orig, to: d, at: Date.now() }];
    const sim = upcoming(history, { ...settings, decalages }, from, HORIZON, q);
    const here = sim.find((x) => x.date === d && x.sport !== 'repos');
    if (!here || here.sport !== p.sport) continue;
    if (d !== orig && basePlan.some((x) => x.date === d && x.sport !== 'repos')) continue;
    if (count(sim) < ref) continue;
    out.push({ date: d, back: d === orig, decalages });
  }
  return out;
}

// Glisser une séance prévue `p` sur le jour `to` (calendrier du Programme). Jour libre : elle y
// va. Jour avec une autre séance prévue : les deux s'échangent. Même liste settings.decalages
// que « Avancer ou décaler » (un décalage par séance, compté depuis son jour d'origine).
// Avec mode 'ajout', l'autre séance reste : deux séances le même jour.
// Refusé si une séance disparaîtrait (deux courses sans jour de repos entre elles, par exemple).
// Rend { decalages, other } ou { error }.
export function dropMove(history, settings, from, q, p, to, mode = 'echange') {
  if (!p || !to || to === p.date) return { error: null };
  if (p.date < from) return { error: 'Cette séance est passée.' };
  if (to < from) return { error: 'Ce jour est passé.' };
  if (history.some((h) => dateOnly(h.date) === to)) return { error: 'Ce jour a déjà une séance faite.' };
  const plan = upcoming(history, settings, from, HORIZON, q);
  const there = plan.filter((x) => x.date === to && x.sport !== 'repos');
  if (there.some((x) => x.sport === p.sport)) return { error: `Il y a déjà ${p.sport === 'muscu' ? 'une muscu' : p.sport === 'natation' ? 'une natation' : 'une course'} ce jour-là.` };
  if (mode !== 'ajout' && there.length > 1) return { error: 'Ce jour a déjà deux séances : impossible d’échanger.' };
  const other = mode === 'ajout' ? null : there[0] || null;
  const kept = mode === 'ajout' ? there : [];
  const at = Date.now();
  const place = (list, item, day) => {
    const orig = item.moved?.from || item.date;
    const rest = list.filter((m) => !(m.from === orig && m.sport === item.sport));
    return day === orig ? rest : [...rest, { sport: item.sport, from: orig, to: day, at }];
  };
  let decalages = place(settings.decalages || [], p, to);
  if (other) decalages = place(decalages, other, p.date);
  const count = (list, sport) => list.filter((x) => x.sport === sport).length;
  const sim = upcoming(history, { ...settings, decalages }, from, HORIZON, q);
  const ok = sim.some((x) => x.date === to && x.sport === p.sport)
    && (!other || sim.some((x) => x.date === p.date && x.sport === other.sport))
    && kept.every((k) => sim.some((x) => x.date === to && x.sport === k.sport))
    && SPORTS.every((sp) => count(sim, sp) >= count(plan, sp));
  if (!ok) {
    const runs = [p, other].some((x) => x?.sport === 'course');
    return { error: runs ? 'Impossible : il faut un jour de repos entre deux courses.' : 'Impossible : une séance sauterait.' };
  }
  return { decalages, other };
}

// Ce que change un bilan qu'on vient d'enregistrer : la prochaine séance du même sport,
// comparée à celle qui vient d'être faite, et les conseils pour la faire.
export function afterBilan(history, entry, settings, from, q = null) {
  const sport = entry.sport || 'course';
  if (sport === 'autre') return afterAutre(history, entry, settings, from, q);
  const next = upcoming(history, settings, from, HORIZON, q).find((p) => p.sport === sport) || null;
  const out = { sport, entryId: entry.id, next, conseils: tipsOf(entry), source: tipsSource(entry), titre: 'Bilan enregistré', detail: next?.reason || '' };
  if (!next) return out;
  if (sport === 'course') {
    const was = runLevel(entry);
    out.verdict = !was ? 'suite' : next.level > was ? 'monte' : next.level < was ? 'recul' : 'garde';
    out.titre = { monte: `Palier ${was} → ${next.level}`, recul: `Retour au palier ${next.level}`, garde: `On garde le palier ${next.level}`, suite: `Prochaine course : palier ${next.level}` }[out.verdict];
  } else if (sport === 'natation') {
    // Comparé au palier visé par la séance (pas aux longueurs faites : nager plus ne fait pas monter d'un coup).
    const swims = swimsOf(history);
    const i = swims.findIndex((h) => h === entry || (entry.id && h.id === entry.id));
    const was = entry.swim?.longueurs ? (i >= 0 ? swimTarget(swims, i, planOptions(q, settings)) : entry.swim.palier || null) : null;
    out.verdict = !was ? 'suite' : next.palier > was ? 'monte' : next.palier < was ? 'recul' : 'garde';
    out.titre = { monte: `Palier ${was} → ${next.palier} · ${next.longueurs} longueurs`, recul: `Retour au palier ${next.palier} · ${next.longueurs} longueurs`, garde: `On garde le palier ${next.palier} · ${next.longueurs} longueurs`, suite: `Prochaine séance : palier ${next.palier} · ${next.longueurs} longueurs` }[out.verdict];
  } else {
    const ups = next.exercices.filter((x) => x.poids && entry.exercices?.some((e) => e.id === x.id && Number(e.poids) && x.poids > Number(e.poids)));
    out.verdict = ups.length ? 'monte' : 'garde';
    out.titre = ups.length ? `Charge en hausse sur ${ups.length} exercice${ups.length > 1 ? 's' : ''}` : 'Mêmes charges, une répétition de plus';
    out.detail = next.exercices.map((x) => `${x.nom.split(' (')[0]} : ${x.reason}`).join(' ');
  }
  return out;
}

// Après une autre activité : où passe la séance qu'elle remplace.
function afterAutre(history, entry, settings, from, q) {
  const out = { sport: 'autre', entryId: entry.id, next: null, conseils: conseils(entry), source: 'regles', titre: 'Activité enregistrée', detail: 'Elle compte dans ton temps d’activité. Le programme ne bouge pas.' };
  if (!entry.remplace) return out;
  const next = upcoming(history, settings, from, HORIZON, q).find((p) => p.sport === entry.remplace) || null;
  out.next = next;
  out.nextSport = entry.remplace;
  if (!next) return out;
  const r = reports(history, planOptions(q, settings), from).find((x) => x.sport === entry.remplace);
  out.verdict = 'decale';
  out.titre = `${SPORT_NOUN[entry.remplace]} décalée au ${shortDay(next.date)}`;
  out.detail = r?.date
    ? 'Premier jour libre après un jour de repos. Pas de rattrapage en double : le reste du programme suit.'
    : `Aucune place avant : il faut un jour de repos après chaque effort, et pas de séance en plus. ${entry.remplace === 'course' ? 'Même palier' : 'Même niveau'} : une activité hors programme ne le fait pas monter.`;
  return out;
}
