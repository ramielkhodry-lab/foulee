import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEVELS, levelSteps, nextRunLevel, nextSwim, upcoming, afterBilan } from '../public/js/plan.js';
import { validateSteps } from '../public/js/track.js';

const run = (date, level, extra = {}) => ({ sport: 'course', date, level, ...extra });

test('tous les paliers sont des séances valides', () => {
  for (const l of LEVELS) validateSteps(levelSteps(l.id));
  const s = levelSteps(2);
  assert.equal(s.filter((x) => x.kind === 'course_lente').length, 6);
  assert.equal(s.reduce((a, x) => a + x.duration, 0), 38 * 60); // 5 + 6×3 + 5×2 + 5
});

test('règles de progression', () => {
  assert.equal(nextRunLevel([]).level, 1);
  assert.equal(nextRunLevel([run('2026-10-26', 2)]).level, 2, 'difficulté non notée : on consolide');
  assert.equal(nextRunLevel([run('2026-10-23', 2), run('2026-10-26', 2)]).level, 3, 'deux réussites : on monte');
  assert.equal(nextRunLevel([run('2026-10-26', 2, { difficulte: 2 })]).level, 3);
  assert.equal(nextRunLevel([run('2026-10-26', 3, { difficulte: 4 })]).level, 3);
  assert.equal(nextRunLevel([run('2026-10-26', 3, { difficulte: 5 })]).level, 2);
  assert.equal(nextRunLevel([run('2026-10-26', 3, { douleur: 'genou' })]).level, 2);
  assert.equal(nextRunLevel([run('2026-10-26', 1, { douleur: 'genou' })]).level, 1);
  assert.equal(nextRunLevel([run('2026-10-26', 12, { difficulte: 1 })]).level, 12);
  const incomplete = run('2026-10-26', 3, { difficulte: 2, steps: levelSteps(3), completedSteps: 4 });
  assert.equal(nextRunLevel([incomplete]).level, 3, 'séance pas finie : on refait');
});

test('historique de Rami : vendredi = 6 × (3+2), mercredi = palier 6 (24 longueurs)', () => {
  const data = JSON.parse(readFileSync(new URL('./fixtures/historique.json', import.meta.url)));
  const plan = upcoming(data.history, {}, '2026-10-27', 7);
  const wed = plan.find((p) => p.date === '2026-10-28');
  const fri = plan.find((p) => p.date === '2026-10-30');
  assert.equal(wed.sport, 'natation');
  assert.equal(wed.longueurs, 24); // 20, 20 (palier 5 réussi 2 fois) puis 28 : un palier de plus
  assert.equal(wed.palier, 6);
  assert.equal(fri.sport, 'course');
  assert.equal(fri.level, 2);
  assert.match(fri.reason, /pas noté la difficulté/);
  const mon = plan.find((p) => p.date === '2026-11-02');
  assert.equal(mon.level, 3, 'lundi suivant : palier 3 si vendredi se passe bien');
});

test('deux jours de course consécutifs : le second devient du repos', () => {
  const plan = upcoming([], { joursCourse: [1, 2], joursNatation: [] }, '2026-11-02', 2);
  assert.deepEqual(plan.map((p) => p.sport), ['course', 'repos']);
});

test('une séance déjà faite ce jour-là disparaît du programme', () => {
  const plan = upcoming([run('2026-10-30', 2)], {}, '2026-10-30', 1);
  assert.deepEqual(plan, []);
});

test('natation : palier consolidé une fois, maintien si difficile', () => {
  const sw = (l, extra = {}) => ({ sport: 'natation', date: '2026-10-14', swim: { bassinM: 25, longueurs: l }, ...extra });
  assert.equal(nextSwim([sw(28)]).longueurs, 28);
  assert.equal(nextSwim([sw(28, { difficulte: 4 })]).longueurs, 28);
  assert.equal(nextSwim([]).longueurs, 16);
});

test('palier déduit d’un déroulé saisi à la main', async () => {
  const { runLevel } = await import('../public/js/plan.js');
  assert.equal(runLevel({ structure: '5 min marche, 6 × (3 min course + 2 min marche), 6-7 min marche.' }), 2);
  assert.equal(runLevel({ structure: '5 min marche, 7 × (2 min course + 2 min marche)' }), 1);
  assert.equal(runLevel({ structure: 'footing libre' }), null);
  const sansPalier = [{ sport: 'course', date: '2026-10-23', structure: '7 × (2 min course + 2 min marche)' }, { sport: 'course', date: '2026-10-26', structure: '6 × (3 min course + 2 min marche)' }];
  assert.equal(nextRunLevel(sansPalier).level, 2);
});

test('questionnaire : sports, objectif, niveau de départ et jours de chaque profil', () => {
  // Frère : course seulement, 10 min sans s'arrêter, objectif 10 km, mardi + samedi.
  const frere = { sports: ['course'], objectifCourse: '10km', niveauCourse: 7, joursCourse: [2, 6] };
  const plan = upcoming([], {}, '2026-11-02', 14, frere);
  assert.ok(plan.length && plan.every((p) => p.sport === 'course'), 'jamais de natation');
  assert.deepEqual([...new Set(plan.map((p) => new Date(`${p.date}T12:00`).getDay()))].sort(), [2, 6]);
  assert.equal(plan[0].level, 7);
  assert.equal(plan[0].max, 18);
  assert.match(plan[0].reason, /questionnaire/);
  // Natation seule, bassin de 50 m, objectif 1 km = 20 longueurs, départ à 24 : plafonné.
  const swim = upcoming([], {}, '2026-11-02', 7, { sports: ['natation'], bassin: 50, objectifNatation: 1000, niveauNatation: 24, joursNatation: [4] });
  assert.deepEqual(swim.map((p) => [p.sport, p.longueurs, p.distance]), [['natation', 20, 1000]]);
});

test('questionnaire : l’historique prime sur le niveau déclaré, l’objectif plafonne', () => {
  const data = JSON.parse(readFileSync(new URL('./fixtures/historique.json', import.meta.url)));
  const q = { sports: ['course', 'natation'], objectifCourse: '10km', niveauCourse: 12, joursCourse: [1, 5], bassin: 25, objectifNatation: 1500, joursNatation: [3] };
  const avant = upcoming(data.history, {}, '2026-10-27', 14);
  const apres = upcoming(data.history, {}, '2026-10-27', 14, q);
  assert.deepEqual(apres.map((p) => [p.date, p.sport, p.level, p.longueurs]), avant.map((p) => [p.date, p.sport, p.level, p.longueurs]), 'le programme de Rami ne bouge pas');
  assert.equal(nextRunLevel([run('2026-10-26', 12, { difficulte: 1 })], { maxLevel: 18 }).level, 13, '10 km : on continue après 30 min');
  assert.equal(nextRunLevel([run('2026-10-26', 14, { difficulte: 1 })], { maxLevel: 12 }).level, 12, 'objectif abaissé : on reste au plafond');
  for (const l of LEVELS) validateSteps(levelSteps(l.id));
});

test('natation de Rami du 28/10 (4/5 partout, avale de l’eau) : même volume, conseils de respiration', async () => {
  const { afterBilan, HORIZON } = await import('../public/js/plan.js');
  const data = JSON.parse(readFileSync(new URL('./fixtures/historique.json', import.meta.url)));
  const swim = { id: 'n28', sport: 'natation', date: '2026-10-28', swim: { bassinM: 25, longueurs: 30, nages: ['crawl', 'brasse', 'dos'], detail: '' }, difficulte: 4, essoufflement: 4, fatigue: 4, douleur: '', commentaire: 'Très fatigué mais bonne fatigue. Quand j’inspire j’avale de l’eau et ça me coupe le rythme' };
  const history = [...data.history, swim];
  const r = afterBilan(history, swim, {}, '2026-10-28');
  assert.equal(r.verdict, 'garde');
  assert.equal(r.next.longueurs, 28); // objectif 30 (palier 7), séance dure : palier 7 gardé
  assert.equal(r.next.date, '2026-11-04');
  assert.ok(r.conseils.some((t) => /bulles|souffle tout/i.test(t)), 'conseil respiration');
  assert.equal(r.next.focus, 'respiration');
  assert.ok(r.next.plan.some((l) => l.startsWith('Respiration')));
  assert.deepEqual(r.next.tips, r.conseils, 'conseils repris sur la carte de la prochaine natation');
  // Programme continu : des séances bien après le 9 novembre.
  const plan = upcoming(history, {}, '2026-10-28', HORIZON);
  assert.ok(plan.some((p) => p.date > '2026-12-31' && p.sport === 'natation'));
  assert.ok(plan.filter((p) => p.date >= '2026-11-09' && p.date < '2026-11-16' && p.sport !== 'repos').length >= 3, 'semaine du 9 : 2 courses + 1 natation');
});

test('natation : recul si douleur ou difficulté 5, montée sinon', () => {
  const sw = (l, extra = {}) => ({ sport: 'natation', date: '2026-10-14', swim: { bassinM: 25, longueurs: l }, ...extra });
  assert.equal(nextSwim([sw(30, { difficulte: 5 })]).longueurs, 24); // palier 7 → 6
  assert.equal(nextSwim([sw(30, { douleur: 'épaule' })]).longueurs, 24);
  assert.equal(nextSwim([sw(30, { essoufflement: 4, fatigue: 4, difficulte: 3 })]).longueurs, 28);
  assert.equal(nextSwim([sw(30, { difficulte: 2 })]).longueurs, 32);
});

test('course : palier qui monte, conseils selon le ressenti', async () => {
  const { afterBilan } = await import('../public/js/plan.js');
  const { conseils } = await import('../public/js/conseils.js');
  const easy = run('2026-10-30', 2, { difficulte: 2 });
  const r = afterBilan([easy], easy, {}, '2026-10-30');
  assert.equal(r.verdict, 'monte');
  assert.equal(r.titre, 'Palier 2 → 3');
  assert.equal(nextRunLevel([run('2026-10-30', 3, { difficulte: 3, essoufflement: 5 })]).level, 3);
  assert.ok(conseils(run('d', 2, { douleur: 'genou droit' })).some((t) => /Genou/.test(t)));
  assert.ok(conseils(run('d', 2, { essoufflement: 4 })).some((t) => /phrase entière/.test(t)));
  assert.ok(conseils(run('d', 2, { commentaire: 'gros point de côté' })).some((t) => /Point de côté/.test(t)));
  assert.equal(conseils(run('d', 2, { difficulte: 3 })).length, 1);
});

// Autre activité à la place d'une séance prévue : décalée, jamais sautée ni doublée.
const Q_RAMI = { sports: ['course', 'natation', 'muscu'], joursCourse: [1, 5], joursNatation: [3], joursMuscu: [2, 6], objectifCourse: '10km' };
const padel = (date, remplace = 'course', extra = {}) => ({ id: 'p1', sport: 'autre', activite: 'Padel', elapsedSec: 5400, date, remplace, ...extra });

test('padel le vendredi à la place de la course : la course passe au lundi, même palier', () => {
  const h = [run('2026-10-26', 2), padel('2026-10-30')];
  const plan = upcoming(h, {}, '2026-10-30', 8, Q_RAMI);
  assert.equal(plan.find((p) => p.date === '2026-10-30'), undefined, 'plus de course ce vendredi');
  assert.equal(plan.find((p) => p.date === '2026-10-31').sport, 'muscu');
  assert.equal(plan.find((p) => p.date === '2026-11-01'), undefined, 'dimanche : repos (muscu la veille)');
  const mon = plan.find((p) => p.date === '2026-11-02');
  assert.equal(mon.sport, 'course');
  assert.equal(mon.level, 2, 'le padel ne fait pas monter le palier');
  assert.match(mon.reason, /remplacée par : padel/);
  assert.deepEqual(plan.filter((p) => p.sport === 'course').map((p) => p.date), ['2026-11-02', '2026-11-06'], 'pas de course en double');
});

test('jour libre précédé d’un repos : la séance y est décalée, la suivante attend un jour', () => {
  // Course L+V seulement : padel vendredi → samedi trop proche, dimanche libre après un samedi libre.
  const q = { sports: ['course'], joursCourse: [1, 5] };
  const plan = upcoming([padel('2026-10-30')], {}, '2026-10-30', 5, q);
  const sun = plan.find((p) => p.date === '2026-11-01');
  assert.equal(sun.sport, 'course');
  assert.match(sun.reason, /Décalée ici/);
  assert.equal(plan.find((p) => p.date === '2026-11-02').sport, 'repos', 'lundi : un jour de repos entre deux courses');
});

test('report passé sans être fait : pas de rattrapage', () => {
  const q = { sports: ['course'], joursCourse: [1, 5] };
  const plan = upcoming([padel('2026-10-30')], {}, '2026-11-02', 7, q);
  assert.equal(plan.filter((p) => p.sport === 'course' && p.date < '2026-11-06').map((p) => p.date).join(), '2026-11-02');
});

test('activité sans séance remplacée : le programme ne bouge pas', () => {
  const h = [run('2026-10-26', 2)];
  const a = upcoming(h, {}, '2026-10-30', 14, Q_RAMI);
  const b = upcoming([...h, padel('2026-10-29', null)], {}, '2026-10-30', 14, Q_RAMI);
  assert.deepEqual(b, a);
});

test('afterBilan d’une autre activité : où passe la séance', () => {
  const h = [run('2026-10-26', 2), padel('2026-10-30')];
  const r = afterBilan(h, h[1], {}, '2026-10-30', Q_RAMI);
  assert.equal(r.verdict, 'decale');
  assert.equal(r.next.date, '2026-11-02');
  assert.match(r.titre, /Course décalée au lundi 2 novembre/);
  assert.ok(r.conseils.length);
});

// --- Décaler / avancer une séance (settings.decalages) ---------------------------
import { moveOptions } from '../public/js/plan.js';
const Q_FRERE = { sports: ['course', 'muscu'], joursCourse: [1, 4], joursMuscu: [2, 6], objectifCourse: '5km' };

test('décaler une muscu du mardi au mercredi : retirée du mardi, posée le mercredi', () => {
  const from = '2026-11-03'; // mardi
  const base = upcoming([], {}, from, 14, Q_FRERE);
  const muscu = base.find((p) => p.date === from);
  assert.equal(muscu.sport, 'muscu');
  const opts = moveOptions([], {}, from, Q_FRERE, muscu);
  const mer = opts.find((o) => o.date === '2026-11-04');
  assert.ok(mer, 'mercredi libre proposé');
  assert.ok(!opts.some((o) => o.date === '2026-11-05'), 'jeudi = course : pas proposé');
  const plan = upcoming([], { decalages: mer.decalages }, from, 14, Q_FRERE);
  assert.equal(plan.find((p) => p.date === from).sport, 'repos');
  const moved = plan.find((p) => p.date === '2026-11-04');
  assert.equal(moved.sport, 'muscu');
  assert.deepEqual(moved.moved, { from });
  assert.match(moved.reason, /Décalée du mardi 3 novembre/);
  assert.equal(plan.filter((p) => p.sport === 'muscu').length, base.filter((p) => p.sport === 'muscu').length);
});

test('avancer une course à aujourd’hui ; jamais deux courses sans repos entre', () => {
  const from = '2026-11-03'; // mardi, course jeudi 5
  const q = { ...Q_FRERE, joursMuscu: [6] };
  const base = upcoming([], {}, from, 14, q);
  const jeudi = base.find((p) => p.date === '2026-11-05');
  const opts = moveOptions([], {}, from, q, jeudi);
  assert.ok(opts.some((o) => o.date === from), 'avancer à aujourd’hui');
  assert.ok(!opts.some((o) => o.date === '2026-11-09' || o.date === '2026-11-08' || o.date === '2026-11-10'), 'pas collé à la course du lundi 9');
  // Couru hier : pas de course aujourd'hui.
  const hier = [run('2026-11-02', 2)];
  const j2 = upcoming(hier, {}, from, 14, q).find((p) => p.date === '2026-11-05');
  assert.ok(!moveOptions(hier, {}, from, q, j2).some((o) => o.date === from));
});

test('décalage annulé par retour au jour d’origine, et oublié une fois la séance faite', () => {
  const from = '2026-11-03';
  const muscu = upcoming([], {}, from, 14, Q_FRERE).find((p) => p.date === from);
  const mer = moveOptions([], {}, from, Q_FRERE, muscu).find((o) => o.date === '2026-11-04');
  const settings = { decalages: mer.decalages };
  const moved = upcoming([], settings, from, 14, Q_FRERE).find((p) => p.date === '2026-11-04');
  const back = moveOptions([], settings, from, Q_FRERE, moved).find((o) => o.back);
  assert.equal(back.date, from);
  assert.deepEqual(back.decalages, []);
  // Faite le mardi malgré tout : le décalage ne sert plus.
  const plan = upcoming([{ sport: 'muscu', date: from, exercices: [] }], settings, from, 14, Q_FRERE);
  assert.notEqual(plan.find((p) => p.date === '2026-11-04')?.sport, 'muscu');
});

test('baisse de palier : proposée, maintenue ou acceptée selon la réponse', () => {
  const sick = { id: 'r1', sport: 'course', date: '2026-11-14T09:00:00', level: 2, douleur: 'ventre', difficulte: 3 };
  const r = nextRunLevel([sick], { maxLevel: 18 });
  assert.equal(r.level, 1);
  assert.deepEqual([r.ask.key, r.ask.from, r.ask.to, r.ask.choix], ['r1', 2, 1, null]);
  const keep = nextRunLevel([sick], { maxLevel: 18, palierChoix: { key: 'r1', choix: 'maintenir' } });
  assert.equal(keep.level, 2);
  assert.equal(keep.ask.choix, 'maintenir');
  assert.equal(nextRunLevel([sick], { maxLevel: 18, palierChoix: { key: 'r1', choix: 'ok' } }).level, 1);
  // Réponse donnée pour une autre course : sans effet.
  assert.equal(nextRunLevel([sick], { maxLevel: 18, palierChoix: { key: 'autre', choix: 'maintenir' } }).level, 1);
  // Au palier 1 : rien à demander.
  assert.equal(nextRunLevel([{ ...sick, level: 1 }], { maxLevel: 18 }).ask, undefined);
  // Le programme suit le choix : la prochaine course est au palier maintenu, et seule elle porte la question.
  const plan = upcoming([sick], { palierChoix: { key: 'r1', choix: 'maintenir' } }, '2026-11-16', 14);
  const courses = plan.filter((x) => x.sport === 'course');
  assert.equal(courses[0].level, 2);
  assert.equal(courses[0].ask.choix, 'maintenir');
  assert.equal(courses[1].ask, undefined);
});

// --- Glisser une séance dans le calendrier (dropMove) ------------------------------
import { dropMove } from '../public/js/plan.js';
const Q_R3 = { sports: ['course', 'natation', 'muscu'], joursCourse: [1, 5], joursNatation: [3], joursMuscu: [2, 6], lieu: 'halteres' };

test('glisser la muscu du samedi sur la course du vendredi : les deux s’échangent', () => {
  const from = '2026-12-02'; // mercredi
  const base = upcoming([], {}, from, 14, Q_R3);
  const sam = base.find((p) => p.date === '2026-12-05');
  assert.equal(sam.sport, 'muscu');
  const r = dropMove([], {}, from, Q_R3, sam, '2026-12-04');
  assert.equal(r.error, undefined);
  assert.equal(r.other.sport, 'course');
  const plan = upcoming([], { decalages: r.decalages }, from, 14, Q_R3);
  const ven = plan.find((p) => p.date === '2026-12-04');
  const sam2 = plan.find((p) => p.date === '2026-12-05');
  assert.equal(ven.sport, 'muscu');
  assert.deepEqual(ven.moved, { from: '2026-12-05' });
  assert.equal(sam2.sport, 'course');
  assert.deepEqual(sam2.moved, { from: '2026-12-04' });
  for (const sp of ['course', 'natation', 'muscu']) assert.equal(plan.filter((p) => p.sport === sp).length, base.filter((p) => p.sport === sp).length, sp);
  // Re-glisser la course sur le vendredi : tout revient comme avant.
  const back = dropMove([], { decalages: r.decalages }, from, Q_R3, sam2, '2026-12-04');
  assert.deepEqual(back.decalages, []);
});

test('glisser sur un jour libre ; refusé si deux courses se suivent ou jour passé', () => {
  const from = '2026-12-02';
  const base = upcoming([], {}, from, 14, Q_R3);
  const ven = base.find((p) => p.date === '2026-12-04');
  const jeu = dropMove([], {}, from, Q_R3, ven, '2026-12-03');
  assert.deepEqual(jeu.decalages.map((m) => [m.sport, m.from, m.to]), [['course', '2026-12-04', '2026-12-03']]);
  assert.equal(upcoming([], { decalages: jeu.decalages }, from, 14, Q_R3).find((p) => p.date === '2026-12-04').sport, 'repos');
  // Course du vendredi le dimanche : collée à celle du lundi.
  assert.match(dropMove([], {}, from, Q_R3, ven, '2026-12-06').error, /jour de repos/);
  assert.match(dropMove([], {}, from, Q_R3, ven, '2026-12-01').error, /passé/);
  // Jour déjà fait : refusé.
  const fait = [{ sport: 'natation', date: '2026-12-02T10:00', swim: { longueurs: 20 } }];
  const v2 = upcoming(fait, {}, from, 14, Q_R3).find((p) => p.date === '2026-12-04');
  assert.match(dropMove(fait, {}, from, Q_R3, v2, '2026-12-02').error, /déjà une séance faite/);
});

test('deux séances le même jour : la muscu du samedi ajoutée au vendredi, la course reste', () => {
  const from = '2026-12-02';
  const sam = upcoming([], {}, from, 14, Q_R3).find((p) => p.date === '2026-12-05');
  const r = dropMove([], {}, from, Q_R3, sam, '2026-12-04', 'ajout');
  assert.equal(r.error, undefined);
  assert.equal(r.other, null);
  const plan = upcoming([], { decalages: r.decalages }, from, 14, Q_R3);
  assert.deepEqual(plan.filter((p) => p.date === '2026-12-04').map((p) => p.sport).sort(), ['course', 'muscu']);
  assert.equal(plan.find((p) => p.date === '2026-12-05').sport, 'repos');
  // Une 3e séance d'un sport déjà là : refusé.
  const ven = plan.find((p) => p.date === '2026-12-04' && p.sport === 'course');
  assert.match(dropMove([], { decalages: r.decalages }, from, Q_R3, ven, '2026-12-04').error ?? 'même jour', /même jour|déjà/);
  // Sans décalage : toujours une seule séance par jour.
  assert.ok(upcoming([], {}, from, 84, Q_R3).every((p, i, a) => !a.some((x, j) => j !== i && x.date === p.date)));
});

// --- Natation par paliers (cas de Rami du 2 décembre) ------------------------------
test('natation : 41 longueurs pour un objectif de 32, le palier monte d’un seul cran au plus', async () => {
  const { swimPalierOf, palierLongueurs } = await import('../public/js/plan.js');
  assert.equal(palierLongueurs(8), 32);
  assert.equal(palierLongueurs(8, 50), 16);
  assert.equal(swimPalierOf(41), 10);
  assert.equal(swimPalierOf(3), 0);
  const sw = (id, date, l, extra = {}) => ({ id, sport: 'natation', date, swim: { bassinM: 25, longueurs: l, ...(extra.swim || {}) }, difficulte: 3, ...extra, swim: { bassinM: 25, longueurs: l, ...(extra.swim || {}) } });
  // Anciennes séances (sans palier enregistré) : 30 puis 41, objectif de l'époque 32.
  const h = [sw('a', '2026-11-25T19:00', 30), sw('b', '2026-12-02T19:00', 41)];
  const n = nextSwim(h);
  assert.deepEqual([n.palier, n.longueurs], [8, 32], 'difficulté 3 : on consolide 32, pas 41');
  assert.match(n.reason, /ne fait pas sauter de palier/);
  const facile = nextSwim([h[0], { ...h[1], difficulte: 2 }]);
  assert.deepEqual([facile.palier, facile.longueurs], [9, 36], 'séance facile : un seul palier de plus');
  // Deuxième séance réussie au palier 8 : palier 9, jamais plus même en nageant 60 longueurs.
  const h2 = [...h, sw('c', '2026-12-09T19:00', 60, { swim: { palier: 8, objectif: 32 } })];
  assert.deepEqual([nextSwim(h2).palier, nextSwim(h2).longueurs], [9, 36]);
  // Objectif pas atteint : même palier.
  const h3 = [...h, sw('c', '2026-12-09T19:00', 28, { swim: { palier: 8, objectif: 32 } })];
  assert.equal(nextSwim(h3).longueurs, 32);
  // Programme : 32, 32 (consolidation), puis 36 deux fois, puis 40.
  const plan = upcoming(h, {}, '2026-12-03', 35, { sports: ['natation'], joursNatation: [3], bassin: 25, objectifNatation: 1500 });
  assert.deepEqual(plan.filter((p) => p.sport === 'natation').map((p) => p.longueurs), [32, 36, 36, 40, 40]);
  assert.equal(plan[0].maxPalier, 15);
  // Bilan : comparé à l'objectif (palier 8), pas aux 41 longueurs faites.
  const r = afterBilan(h, h[1], {}, '2026-12-03', { sports: ['natation'], joursNatation: [3], bassin: 25, objectifNatation: 1500 });
  assert.equal(r.verdict, 'garde');
  assert.match(r.titre, /palier 8 · 32 longueurs/);
});

test('natation : objectif enregistré avec la séance = palier prévu ce jour-là', async () => {
  const { swimObjectif } = await import('../public/js/plan.js');
  const q = { sports: ['natation'], joursNatation: [3], bassin: 25, objectifNatation: 1500 };
  const h = [{ id: 'a', sport: 'natation', date: '2026-11-25T19:00', swim: { bassinM: 25, longueurs: 30 }, difficulte: 3 }];
  assert.deepEqual(swimObjectif(h, {}, q, '2026-12-02T19:00'), { objectif: 28, palier: 7 }); // une seule séance de 30 : palier 7 consolidé
});
