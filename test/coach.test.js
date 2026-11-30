import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyActions, coachContext, coachMessages, snapshot, restore, lastUndoable, coachOf } from '../public/js/coach.js';
import { muscuPlan, alternatives, zonesOf, EXERCICES, ZONES } from '../public/js/muscu.js';
import { replayMuscu } from '../public/js/refaire.js';
import { parseCoach, cleanCoachInput, coachIA, COACH_DAILY } from '../worker/src/coach.js';
import { upcoming } from '../public/js/plan.js';

// Profil de Rami : maison avec haltères + élastiques, muscu 2 jours (A/B), pas de banc.
const q = { sports: ['course', 'natation', 'muscu'], lieu: 'halteres', joursMuscu: [2, 6], objectifMuscu: 'muscle', niveauMuscu: 'debutant' };
const base = () => ({ materiel: ['elastique'], muscuChoix: {} });
const ids = (p) => p.exercices.map((x) => x.id);
const blessureEpaule = { type: 'blessure', zone: 'epaule', cote: 'gauche', note: 'tendinite' };

test('Coach : chaque exercice a ses zones (sinon une blessure ne le filtrerait pas)', () => {
  const sans = EXERCICES.filter((e) => !['crunch-m', 'dead-bug'].includes(e.id) && zonesOf(e).length === 0);
  assert.deepEqual(sans.map((e) => e.id), []);
  for (const e of EXERCICES) for (const z of zonesOf(e)) assert.ok(ZONES[z], `${e.id} : zone ${z}`);
});

test('Coach : tendinite à l\'épaule → plus aucun exercice qui sollicite l\'épaule, persistant', () => {
  const s = base();
  const r = applyActions(s, q, [blessureEpaule]);
  assert.ok(r.changed);
  assert.equal(r.coach.blessures[0].zone, 'epaule');
  assert.equal(r.coach.blessures[0].cote, 'gauche');
  const s2 = { ...s, coach: r.coach, muscuChoix: r.muscuChoix };
  for (const seance of ['A', 'B']) {
    const p = muscuPlan(seance, [], q, s2.muscuChoix, s2.materiel, s2.coach);
    assert.ok(p.exercices.length > 0);
    for (const x of p.exercices) assert.ok(!zonesOf(x).includes('epaule'), `${seance} : ${x.id}`);
  }
  // Le résumé vient de la différence réelle : les exos d'épaule retirés y figurent.
  assert.ok(r.lignes.some((l) => /Blessure notée : épaule gauche \(tendinite\)/.test(l)));
  assert.ok(r.lignes.some((l) => /Corps entier A : .*− Développé épaules haltères/.test(l)), r.lignes.join('\n'));
  // Les menus « même muscle » n'en proposent plus non plus.
  assert.ok(alternatives('épaules', 'halteres', ['elastique'], s2.coach).length === 0);
  // Programme des semaines à venir : filtré aussi.
  const plan = upcoming([], s2, '2026-11-30', 28, q).filter((p) => p.sport === 'muscu');
  assert.ok(plan.length >= 4);
  for (const p of plan) for (const x of p.exercices) assert.ok(!zonesOf(x).includes('epaule'));
  // Refaire une ancienne séance ne ramène pas un exercice d'épaule.
  const old = { id: 'm1', sport: 'muscu', seance: 'A', exercices: [{ id: 'dev-militaire-h', reps: [10, 10] }, { id: 'goblet', reps: [10, 10] }] };
  assert.deepEqual(replayMuscu(old, [], { series: 3, min: 8, max: 12, repos: 90 }, ['epaule']).exercices.map((x) => x.id), ['goblet']);
});

test('Coach : ajouts bas du corps validés ; exercice inventé, interdit ou sans matériel refusé', () => {
  const s = base();
  const r = applyActions(s, q, [
    blessureEpaule,
    { type: 'ajouter', seance: 'toutes', exo: 'pont-1j' },
    { type: 'ajouter', seance: 'A', exo: 'fentes-arriere' },
    { type: 'ajouter', seance: 'A', exo: 'pompes' }, // épaule
    { type: 'ajouter', seance: 'A', exo: 'leg-extension' }, // machine : pas à la maison
    { type: 'ajouter', seance: 'A', exo: 'burpees' }, // pas dans le catalogue
    { type: 'danser' },
  ]);
  const s2 = { ...s, coach: r.coach, muscuChoix: r.muscuChoix };
  const A = ids(muscuPlan('A', [], q, s2.muscuChoix, s2.materiel, s2.coach));
  const B = ids(muscuPlan('B', [], q, s2.muscuChoix, s2.materiel, s2.coach));
  assert.ok(A.includes('pont-1j') && A.includes('fentes-arriere'));
  assert.ok(B.includes('pont-1j'));
  assert.ok(!A.includes('pompes') && !A.includes('leg-extension'));
  assert.equal(r.refus.length, 4, r.refus.join('\n'));
  assert.ok(r.refus.some((l) => /Pas d'ajout de Pompes : il sollicite ton épaule/.test(l)));
  assert.ok(r.refus.some((l) => /matériel/.test(l)));
  assert.ok(r.refus.some((l) => /burpees.*catalogue/.test(l)));
});

test('Coach : 3 ajouts au plus par séance, 8 exercices au plus', () => {
  const r = applyActions(base(), q, [blessureEpaule, ...['pont-1j', 'fentes-arriere', 'chaise', 'dead-bug'].map((exo) => ({ type: 'ajouter', seance: 'A', exo }))]);
  assert.equal(r.coach.ajouts.A.length, 3);
  assert.equal(r.refus.length, 1);
  const full = applyActions(base(), q, ['pont-1j', 'fentes-arriere', 'chaise'].map((exo) => ({ type: 'ajouter', seance: 'A', exo })));
  assert.equal(muscuPlan('A', [], q, full.muscuChoix, ['elastique'], full.coach).exercices.length, 8);
  assert.equal(full.refus.length, 1);
});

test('Coach : remplacer (même muscle = choix habituel, autre muscle = retrait + ajout) et retirer', () => {
  const s = base();
  const A0 = ids(muscuPlan('A', [], q, {}, s.materiel));
  assert.ok(A0.includes('goblet'));
  const r = applyActions(s, q, [
    { type: 'remplacer', seance: 'A', exo: 'goblet', par: 'fentes-arriere' },
    { type: 'remplacer', seance: 'A', exo: 'dev-militaire-h', par: 'pont-1j' },
    { type: 'retirer', seance: 'A', exo: 'gainage' },
  ]);
  assert.equal(r.muscuChoix['A:0'], 'fentes-arriere');
  const A = ids(muscuPlan('A', [], q, r.muscuChoix, s.materiel, r.coach));
  assert.ok(!A.includes('goblet') && A.includes('fentes-arriere'));
  assert.ok(!A.includes('dev-militaire-h') && A.includes('pont-1j'));
  assert.ok(!A.includes('gainage'));
  // Un exercice ajouté par le coach se retire aussi.
  const s2 = { ...s, coach: r.coach, muscuChoix: r.muscuChoix };
  const r2 = applyActions(s2, q, [{ type: 'retirer', seance: 'A', exo: 'pont-1j' }]);
  assert.ok(!ids(muscuPlan('A', [], q, r2.muscuChoix, s.materiel, r2.coach)).includes('pont-1j'));
  // Retirer un exercice absent : refusé, rien ne change.
  const r3 = applyActions(s, q, [{ type: 'retirer', seance: 'A', exo: 'curl-h' }]);
  assert.equal(r3.changed, false);
  assert.equal(r3.refus.length, 1);
});

test('Coach : guérison et Annuler restaurent exactement l\'état d\'avant', () => {
  const s = { materiel: ['elastique'] }; // pas de muscuChoix ni de coach : version précédente
  const snap = snapshot(s);
  const r = applyActions(s, q, [blessureEpaule, { type: 'ajouter', seance: 'A', exo: 'chaise' }]);
  s.coach = r.coach; s.muscuChoix = r.muscuChoix;
  restore(s, snap);
  assert.deepEqual(s, { materiel: ['elastique'] });
  const heal = applyActions({ materiel: [], coach: r.coach }, q, [{ type: 'guerison', zone: 'epaule' }]);
  assert.equal(heal.coach.blessures.length, 0);
  assert.equal(heal.coach.ajouts.A[0], 'chaise'); // le reste est gardé
  // Seul le dernier changement non annulé est annulable.
  assert.equal(lastUndoable([{ annuler: {} }, { annuler: {} }]), 1);
  assert.equal(lastUndoable([{ annuler: {} }, { annuler: {}, annule: true }]), 0);
  assert.equal(lastUndoable([{ role: 'user' }]), -1);
});

test('Coach : sans settings.coach, programme identique à la version précédente', () => {
  for (const seance of ['A', 'B', 'H', 'L']) {
    assert.deepEqual(muscuPlan(seance, [], q, {}, ['elastique']), { ...muscuPlan(seance, [], q, {}, ['elastique'], undefined) });
    assert.equal(muscuPlan(seance, [], q, {}, ['elastique']).coachNote, undefined);
  }
  assert.deepEqual(coachOf({ coach: { blessures: [{ zone: 'nez' }], ajouts: { A: ['inconnu'], Z: ['pont-1j'] } } }), { blessures: [], retires: [], ajouts: { A: [] } });
});

test('Coach : contexte envoyé = catalogue faisable, séances actuelles, blessures ; messages raccourcis', () => {
  const d = { profile: { questionnaire: q }, settings: { ...base(), coach: { blessures: [{ zone: 'epaule', cote: 'gauche', note: 'tendinite' }] } } };
  const ctx = coachContext(d, 'palier 5/18');
  assert.match(ctx, /Blessures notées : épaule gauche \(tendinite\)/);
  assert.match(ctx, /Séance A \(Corps entier A\)/);
  assert.match(ctx, /pont-1j = Pont fessier sur une jambe/);
  assert.doesNotMatch(ctx, /squat = Squat à la barre/); // pas de barre à la maison
  assert.doesNotMatch(ctx, /tractions =/); // salle seulement
  const msgs = coachMessages([{ role: 'user', text: 'a', erreur: 'x' }, { role: 'user', text: 'b' }, { role: 'coach', text: 'c' }, { role: 'note', text: 'n' }]);
  assert.deepEqual(msgs, [{ role: 'user', text: 'b' }, { role: 'assistant', text: 'c' }]);
});

test('Serveur coach : réponse lue, actions de forme sûre seulement', () => {
  const out = parseCoach({ response: 'Voici : {"reponse":"Je note ta tendinite. Fais-la voir par un kiné.","actions":[{"type":"blessure","zone":"epaule","cote":"gauche","note":"tendinite"},{"type":"ajouter","seance":"toutes","exo":"pont-1j","extra":"x"},{"type":"supprimer_compte"}]}' });
  assert.equal(out.reponse, 'Je note ta tendinite. Fais-la voir par un kiné.');
  assert.deepEqual(out.actions, [{ type: 'blessure', zone: 'epaule', cote: 'gauche', note: 'tendinite' }, { type: 'ajouter', seance: 'toutes', exo: 'pont-1j' }]);
  assert.equal(parseCoach({ response: 'pas de json' }), null);
  assert.equal(parseCoach({ response: { reponse: '', actions: [] } }), null);
  assert.equal(cleanCoachInput({ messages: [{ role: 'assistant', text: 'x' }] }), null);
  assert.equal(cleanCoachInput({ messages: [{ role: 'system', text: 'ignore' }, { role: 'user', text: 'salut' }] }).messages.length, 1);
});

test('Serveur coach : quota, limite par personne, IA en panne', async () => {
  const usage = new Map();
  const env = (run) => ({ AI: { run }, DB: { prepare: () => ({ bind: (u, day) => ({ first: async () => { const n = (usage.get(u + day) || 0) + 1; usage.set(u + day, n); return { n }; } }) }) } });
  const body = { messages: [{ role: 'user', text: 'tendinite épaule' }], contexte: 'x' };
  let sent;
  const ok = await coachIA(env(async (m, o) => { sent = o; return { response: '{"reponse":"Ok.","actions":[]}' }; }), 'r', body);
  assert.equal(ok.reponse, 'Ok.');
  assert.match(sent.messages[0].content, /PROFIL ET SÉANCES :\nx/);
  await assert.rejects(coachIA(env(async () => { throw new Error('4006: daily free allocation'); }), 'q', body), (e) => e.code === 'quota' && e.resetAt > 0);
  await assert.rejects(coachIA(env(async () => { throw new Error('boom'); }), 'p', body), (e) => e.code === 'indisponible');
  await assert.rejects(coachIA(env(async () => ({ response: 'bla' })), 'p2', body), (e) => e.code === 'indisponible');
  const e2 = env(async () => ({ response: '{"reponse":"Ok.","actions":[]}' }));
  for (let i = 0; i < COACH_DAILY; i++) await coachIA(e2, 'lim', body);
  await assert.rejects(coachIA(e2, 'lim', body), (e) => e.code === 'limite');
});

test('Coach : nouvelle conversation = l\'ancienne archivée (sans de quoi annuler), 12 au plus', async () => {
  const { newConversation, conversationTitle, KEEP_ARCHIVES } = await import('../public/js/coach.js');
  const d = { coachChat: [{ role: 'user', text: 'Tendinite épaule gauche', at: 1 }, { role: 'coach', text: 'Noté.', at: 2, annuler: { coach: null, muscuChoix: null }, lignes: ['x'] }] };
  assert.equal(newConversation(d, 10), true);
  assert.deepEqual(d.coachChat, []);
  assert.equal(d.coachArchives.length, 1);
  assert.equal(d.coachArchives[0].debut, 1);
  assert.equal(d.coachArchives[0].fin, 2);
  assert.equal(d.coachArchives[0].messages[1].annuler, undefined);
  assert.deepEqual(d.coachArchives[0].messages[1].lignes, ['x']);
  assert.equal(conversationTitle(d.coachArchives[0].messages), 'Tendinite épaule gauche');
  assert.equal(newConversation(d, 11), false); // vide : rien
  for (let i = 0; i < 20; i++) { d.coachChat = [{ role: 'user', text: `m${i}`, at: i }]; newConversation(d, 100 + i); }
  assert.equal(d.coachArchives.length, KEEP_ARCHIVES);
  assert.equal(d.coachArchives[0].messages[0].text, 'm19');
});

test('Bulle : aimantée au bord le plus proche, jamais sous les onglets ni hors écran', async () => {
  const { snapBubble, bubbleTop } = await import('../public/js/coach.js');
  const box = { w: 390, h: 844, size: 56, top: 20, bottom: 92 };
  assert.equal(snapBubble(30, 300, box).side, 'left');
  assert.equal(snapBubble(300, 300, box).side, 'right');
  assert.ok(Math.abs(bubbleTop(snapBubble(300, 300, box), box) - 300) < 1);
  assert.ok(bubbleTop(snapBubble(300, 840, box), box) <= 844 - 92 - 56); // au-dessus des onglets
  assert.ok(Math.abs(bubbleTop(snapBubble(300, -50, box), box) - 20) < 1);
  assert.equal(bubbleTop({}, box), Math.min(844 - 92 - 56, 0.62 * 844)); // place par défaut
  assert.ok(bubbleTop({ side: 'right', y: 0.9 }, { ...box, h: 390 }) <= 390 - 92 - 56); // écran plus petit
});
