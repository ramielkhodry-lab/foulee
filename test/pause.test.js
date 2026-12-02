import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upcoming, pauseOf, nextRunLevel, nextSwim, planOptions } from '../public/js/plan.js';
import { applyActions, snapshot, restore, coachContext } from '../public/js/coach.js';
import { parseCoach, SYSTEM } from '../worker/src/coach.js';

// Rami : course lundi/vendredi, natation mercredi, muscu mardi/samedi.
const q = { sports: ['course', 'natation', 'muscu'], joursCourse: [1, 5], joursNatation: [3], joursMuscu: [2, 6], lieu: 'halteres' };
const swim = (id, date, longueurs, extra = {}, palier = undefined) => ({ id, sport: 'natation', date, swim: { longueurs, bassinM: 25, ...(palier ? { palier } : {}) }, difficulte: 3, ...extra });
const run = (id, date, level, extra = {}) => ({ id, sport: 'course', date, level, difficulte: 3, ...extra });
const first = (h, settings, from, sport) => upcoming(h, settings, from, 14, q).find((p) => p.sport === sport);

test('Pause : séances manquées comptées sur les jours du sport, hors séances remplacées', () => {
  const h = [swim('s1', '2026-11-04T10:00', 30)];
  assert.equal(pauseOf(h, 'natation', '2026-11-11', [3]), null); // jour même de la séance suivante : 0 manquée
  assert.equal(pauseOf(h, 'natation', '2026-11-18', [3]), null); // 1 manquée (le 11)
  assert.equal(pauseOf(h, 'natation', '2026-11-25', [3]).manquees, 2);
  assert.equal(pauseOf(h, 'natation', '2026-12-02', [3]).manquees, 3);
  const autre = [...h, { sport: 'autre', remplace: 'natation', date: '2026-11-18' }];
  assert.equal(pauseOf(autre, 'natation', '2026-11-25', [3]), null);
  assert.equal(pauseOf(h, 'natation', null, [3]), null); // sans date : jamais de baisse (anciens appels)
});

test('Pause natation : 2 manquées → 80 %, 4 → 65 %, « Garder mon objectif » respecté', () => {
  const h = [swim('s1', '2026-11-04T10:00', 30)];
  assert.equal(first(h, {}, '2026-11-18', 'natation').longueurs, 28); // 1 manquée : palier 7 consolidé
  const p2 = first(h, {}, '2026-11-25', 'natation');
  assert.equal(p2.longueurs, 24); // 750 m × 0,8 = 600 m : palier 6
  assert.match(p2.reason, /2 séances manquées/);
  assert.deepEqual([p2.ask.from, p2.ask.to, p2.ask.choix], [28, 24, null]);
  const p4 = first(h, {}, '2026-12-09', 'natation');
  assert.equal(p4.longueurs, 20); // 750 m × 0,65 = 488 m : palier 5
  const garde = first(h, { natationChoix: { key: 'pause:s1', choix: 'maintenir' } }, '2026-11-25', 'natation');
  assert.equal(garde.longueurs, 28);
  // Une fois la séance de reprise faite (palier 6 enregistré), plus de baisse : on consolide le palier 6.
  const apres = first([...h, swim('s2', '2026-11-25T10:00', 24, {}, 6)], {}, '2026-11-26', 'natation');
  assert.equal(apres.longueurs, 24);
  assert.equal(apres.ask, undefined);
});

test('Pause course : 2 manquées → −1 palier, 4 → −2, mesuré au jour de la course prévue', () => {
  const h = [run('r1', '2026-11-06T09:00', 6)]; // vendredi
  // Mardi 17 : lundi 9 et vendredi 13 manqués, course prévue vendredi 20 (lundi 16 aussi) → 3 manquées.
  const p = first(h, {}, '2026-11-17', 'course');
  assert.equal(p.date, '2026-11-20');
  assert.equal(p.level, 5);
  assert.match(p.reason, /3 séances manquées/);
  assert.equal(p.ask.pause, 3);
  const p4 = first(h, {}, '2026-11-24', 'course'); // 9, 13, 16, 20, 23 manqués
  assert.equal(p4.level, 4);
  const garde = first(h, { palierChoix: { key: 'pause:r1', choix: 'maintenir' } }, '2026-11-17', 'course');
  assert.equal(garde.level, 6);
  // Palier choisi après la dernière course : prioritaire, pas de baisse.
  const choisi = first(h, { palierManuel: { level: 6, at: '2026-11-16T10:00' } }, '2026-11-17', 'course');
  assert.equal(choisi.level, 6);
  // Une course libre récente compte comme une reprise.
  const libre = first([...h, { id: 'l1', sport: 'course', date: '2026-11-16T09:00', libre: true }], {}, '2026-11-17', 'course');
  assert.equal(libre.ask, undefined);
});

test('Pause : sans opts.today, nextRunLevel et nextSwim inchangés', () => {
  const opts = planOptions(q, {});
  assert.equal(nextRunLevel([run('r1', '2026-01-01', 6)], opts).level, 6);
  assert.equal(nextSwim([swim('s1', '2026-01-01', 30)], opts).longueurs, 28);
});

const plan = {
  course: { date: '2026-12-04', level: 5, max: 12, label: 'x', reason: 'r', base: 5, derniere: '2026-11-28' },
  natation: { date: '2026-12-02', longueurs: 24, bassin: 25, max: 60, reason: 'Reprise', base: 32, derniere: '2026-11-04' },
};

test('Coach : règle la prochaine natation et course dans les limites, Annuler restaure', () => {
  const settings = { muscuChoix: {} };
  const res = applyActions(settings, q, [{ type: 'natation', longueurs: 20 }, { type: 'course', palier: 4 }], plan, '2026-12-02T14:00:00');
  assert.ok(res.changed);
  assert.deepEqual(res.natationManuel, { longueurs: 20, at: '2026-12-02T14:00:00' });
  assert.deepEqual(res.palierManuel, { level: 4, at: '2026-12-02T14:00:00', coach: true });
  assert.equal(res.lignes.length, 2);
  // Trop haut : refusé (au plus base + 2 longueurs, base + 1 palier).
  const trop = applyActions(settings, q, [{ type: 'natation', longueurs: 40 }, { type: 'course', palier: 8 }, { type: 'natation', longueurs: 2 }], plan);
  assert.equal(trop.changed, false);
  assert.equal(trop.refus.length, 3);
  assert.equal(applyActions(settings, q, [{ type: 'natation', longueurs: 34 }], plan).natationManuel.longueurs, 34);
  // Annuler
  const s2 = { muscuChoix: {}, palierManuel: { level: 7, at: 'x' } };
  const snap = snapshot(s2);
  s2.palierManuel = res.palierManuel; s2.natationManuel = res.natationManuel;
  restore(s2, snap);
  assert.deepEqual(s2.palierManuel, { level: 7, at: 'x' });
  assert.equal('natationManuel' in s2, false);
  // Ancien message (snapshot sans ces clés) : on n'y touche pas.
  const s3 = { natationManuel: { longueurs: 20, at: 'y' } };
  restore(s3, { coach: null, muscuChoix: null });
  assert.deepEqual(s3.natationManuel, { longueurs: 20, at: 'y' });
});

test('Coach : réglage natation suivi par le programme, puis le bilan reprend la main', () => {
  const h = [swim('s1', '2026-11-04T10:00', 30)];
  const settings = { natationManuel: { longueurs: 20, at: '2026-12-02T14:00:00' } };
  const p = first(h, settings, '2026-12-02', 'natation');
  assert.equal(p.longueurs, 20);
  assert.match(p.reason, /avec le coach/);
  const apres = first([...h, swim('s2', '2026-12-02T18:00', 20, {}, 5)], settings, '2026-12-03', 'natation');
  assert.equal(apres.longueurs, 20); // palier 5 consolidé une fois
  const c = first([run('r1', '2026-11-28T09:00', 5)], { palierManuel: { level: 4, at: '2026-12-02T14:00:00', coach: true } }, '2026-12-02', 'course');
  assert.match(c.reason, /avec le coach/);
});

test('Coach : contexte avec course, natation, dernière séance et limites ; serveur garde palier/longueurs', () => {
  const ctx = coachContext({ profile: { questionnaire: q }, settings: {}, history: [] }, plan, '2026-12-02');
  assert.match(ctx, /Natation : prochaine séance le 2026-12-02, 24 longueurs/);
  assert.match(ctx, /il y a 28 jours/);
  assert.match(ctx, /Longueurs autorisées : 4 à 36/);
  assert.match(ctx, /Paliers autorisés : 1 à 6/);
  const r = parseCoach({ response: '{"reponse":"Oui, baisse.","actions":[{"type":"natation","longueurs":"20"},{"type":"auto","sport":"course"},{"type":"hack"}]}' });
  assert.deepEqual(r.actions, [{ type: 'natation', longueurs: 20 }, { type: 'auto', sport: 'course' }]);
  assert.match(SYSTEM, /Ne réponds jamais seulement « c'est géré par l'app »/);
});

// --- Séance déplacée : jamais comptée manquée -------------------------------------
test('Pause : une course déplacée ne compte pas manquée à son jour d’origine', () => {
  const h = [run('r1', '2026-11-27T08:00', 5)]; // vendredi
  const dec = [{ sport: 'course', from: '2026-12-04', to: '2026-12-05', at: 1 }]; // ven 4 → sam 5
  // Samedi 5 : lundi 30 manqué (1), vendredi 4 déplacé (0).
  assert.equal(pauseOf(h, 'course', '2026-12-05', [1, 5])?.manquees, 2); // sans le décalage : vendredi compté
  assert.equal(pauseOf(h, 'course', '2026-12-05', [1, 5], dec), null);
  // Lundi 7 sans avoir couru samedi : c'est le samedi qui compte, pas le vendredi.
  assert.equal(pauseOf(h, 'course', '2026-12-07', [1, 5], dec).manquees, 2);
  // Dans le programme : la course de samedi garde son palier, sans question de reprise.
  const p = first(h, { decalages: dec }, '2026-12-02', 'course');
  assert.equal(p.date, '2026-12-05');
  assert.equal(p.ask, undefined);
  assert.equal(p.level, first(h, {}, '2026-12-02', 'course').level);
});
