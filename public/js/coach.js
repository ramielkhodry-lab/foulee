// Chat avec le coach : ce qu'on envoie à l'IA, et surtout la validation des changements
// qu'elle propose avant de les appliquer. L'IA ne touche jamais aux données : elle renvoie
// des actions, et ce fichier décide seul de ce qui passe.
//
// Garde-fous : exercices pris dans le catalogue seulement, faisables avec le matériel de la
// personne, aucun exercice qui sollicite une zone blessée déclarée, 3 ajouts au plus par
// séance et 8 exercices au plus. La course n'est jamais modifiée : son palier reste décidé
// par les règles (ou choisi par la personne dans Programme).
//
// Données (toutes optionnelles, ignorées par les versions précédentes de l'app) :
// - settings.coach = { blessures: [{ zone, cote, note, depuis }], retires: ['A:3'], ajouts: { A: ['pont-1j'] } }
// - settings.muscuChoix : même réglage que le menu « même muscle » de l'app ;
// - coachChat (à la racine des données) : les derniers messages, avec de quoi annuler.

import { LIEUX, SEANCES, ZONES, AJOUT_SLOT, byId, alternatives, faisables, seanceExercises, zonesOf, zonesBloquees } from './muscu.js';

export const MAX_AJOUTS = 3; // par séance
export const MAX_EXOS = 8; // par séance
export const MAX_ACTIONS = 8; // par réponse
export const KEEP_MESSAGES = 40;
export const SEND_MESSAGES = 10; // derniers messages envoyés à l'IA
const COTES = ['gauche', 'droite', 'les deux'];

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const lieuOf = (q) => (LIEUX[q?.lieu] ? q.lieu : 'salle');
export const cycleOf = (q) => ((q?.joursMuscu || []).length >= 4 ? ['H', 'L'] : ['A', 'B']);

// settings.coach relu proprement (champ absent ou abîmé = rien de changé).
export function coachOf(settings) {
  const c = settings?.coach || {};
  const blessures = (Array.isArray(c.blessures) ? c.blessures : []).filter((b) => b && ZONES[b.zone]);
  const retires = (Array.isArray(c.retires) ? c.retires : []).filter((k) => typeof k === 'string');
  const ajouts = {};
  for (const [s, list] of Object.entries(c.ajouts || {})) if (SEANCES[s] && Array.isArray(list)) ajouts[s] = list.filter((id) => byId(id));
  return { blessures, retires, ajouts };
}
export const hasCoachChanges = (settings) => {
  const c = coachOf(settings);
  return c.blessures.length > 0 || c.retires.length > 0 || Object.values(c.ajouts).some((l) => l.length);
};

const blessureLabel = (b) => `${ZONES[b.zone]}${b.cote && b.cote !== 'les deux' ? ` ${b.cote}` : ''}${b.note ? ` (${b.note})` : ''}`;
export const blessuresText = (settings) => coachOf(settings).blessures.map(blessureLabel);

// Exercices de chaque séance du cycle, changements du coach compris.
function seancesNow(settings, q, coach, choix) {
  const out = {};
  for (const s of cycleOf(q)) out[s] = seanceExercises(s, lieuOf(q), choix, settings.materiel, coach).list;
  return out;
}

// Ce que l'IA reçoit : le profil utile, les séances actuelles et le catalogue autorisé.
// course : une ligne sur la course (palier), juste pour que le coach en parle juste.
export function coachContext(d, course = '') {
  const q = d.profile?.questionnaire || {};
  const settings = d.settings || {};
  const coach = coachOf(settings);
  const lieu = lieuOf(q);
  const sports = q.sports || [];
  const seances = seancesNow(settings, q, coach, settings.muscuChoix || {});
  const lignes = [
    sports.length && `Sports pratiqués : ${sports.join(', ')}`,
    `Lieu de musculation : ${LIEUX[lieu].label}${(settings.materiel || []).length ? `, avec aussi : ${settings.materiel.join(', ')}` : ''}`,
    course && `Course : ${course} (décidé par les règles de l'app, le coach n'y touche pas)`,
    `Blessures notées : ${coach.blessures.length ? coach.blessures.map(blessureLabel).join(' ; ') : 'aucune'}`,
    'Séances de musculation actuelles :',
    ...Object.entries(seances).map(([s, list]) => `- Séance ${s} (${SEANCES[s].titre}) : ${list.map(({ ex }) => `${ex.id} = ${ex.nom.split(' (')[0]} [${ex.muscle}]`).join(' ; ') || 'vide'}`),
    'Catalogue (exercices faisables avec son matériel ; id = nom [muscle] {zones sollicitées}) :',
    ...faisables(lieu, settings.materiel).map((e) => `${e.id} = ${e.nom} [${e.muscle}] {${zonesOf(e).join(', ') || 'aucune'}}`),
  ].filter(Boolean);
  return lignes.join('\n');
}

// Les derniers messages, au format attendu par le serveur.
export function coachMessages(chat = []) {
  return chat.filter((m) => (m.role === 'user' || m.role === 'coach') && m.text && !m.erreur)
    .slice(-SEND_MESSAGES)
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: clip(m.text, 1200) }));
}

// Liste de séances visée par une action : 'A', 'B'… ou 'toutes'.
const targets = (seance, q) => {
  const cycle = cycleOf(q);
  if (seance === 'toutes' || seance === 'all' || seance == null || seance === '') return cycle;
  const s = String(seance).toUpperCase();
  return cycle.includes(s) ? [s] : null;
};

// Applique les actions proposées par l'IA sur une copie des réglages.
// Retour : nouveaux settings.coach et settings.muscuChoix, lignes de résumé, refus expliqués.
export function applyActions(settings, q, actions) {
  const coach = structuredClone(coachOf(settings));
  const choix = { ...(settings.muscuChoix || {}) };
  const lieu = lieuOf(q);
  const extra = settings.materiel;
  const refus = [];
  const blessuresLignes = [];
  const before = seancesNow(settings, q, coachOf(settings), settings.muscuChoix || {});
  const now = () => seancesNow(settings, q, coach, choix);
  const nomOf = (id) => byId(id)?.nom.split(' (')[0] || id;
  // Exercice faisable et sans zone blessée (blessures de cette réponse comprises).
  const ok = (ex) => ex && alternatives(ex.muscle, lieu, extra, coach).some((e) => e.id === ex.id);
  const whyNot = (id) => {
    const ex = byId(id);
    if (!ex) return `« ${clip(id, 40)} » n'est pas dans le catalogue des exercices`;
    const z = zonesOf(ex).filter((x) => zonesBloquees(coach).includes(x));
    if (z.length) return `il sollicite ${z.map((x) => `ton ${ZONES[x]}`).join(' et ')}, noté${z.length > 1 ? 's' : ''} blessé${z.length > 1 ? 's' : ''}`;
    return 'il demande du matériel que tu n\'as pas déclaré';
  };

  for (const a of (Array.isArray(actions) ? actions : []).slice(0, MAX_ACTIONS)) {
    const type = a?.type;
    if (type === 'blessure') {
      if (!ZONES[a.zone]) { refus.push(`Zone « ${clip(a.zone, 30)} » inconnue : je ne peux noter que ${Object.values(ZONES).join(', ')}.`); continue; }
      const b = { zone: a.zone, cote: COTES.includes(a.cote) ? a.cote : null, note: clip(a.note, 60) || null, depuis: new Date().toLocaleDateString('sv-SE') };
      const i = coach.blessures.findIndex((x) => x.zone === a.zone);
      if (i >= 0) coach.blessures[i] = { ...coach.blessures[i], ...b, depuis: coach.blessures[i].depuis };
      else coach.blessures.push(b);
      blessuresLignes.push(`Blessure notée : ${blessureLabel(b)}. Plus aucun exercice qui sollicite ${b.zone === 'dos' ? 'le' : 'ton'} ${ZONES[b.zone]} dans tes séances.`);
    } else if (type === 'guerison') {
      const i = coach.blessures.findIndex((x) => x.zone === a.zone);
      if (i < 0) { refus.push(`Aucune blessure notée à cet endroit (${clip(a.zone, 30)}).`); continue; }
      blessuresLignes.push(`Blessure retirée : ${blessureLabel(coach.blessures[i])}.`);
      coach.blessures.splice(i, 1);
    } else if (type === 'retirer' || type === 'remplacer') {
      const list = targets(a.seance, q);
      if (!list) { refus.push(`Séance « ${clip(a.seance, 10)} » inconnue.`); continue; }
      if (type === 'remplacer' && !ok(byId(a.par))) { refus.push(`Pas de remplacement par ${nomOf(a.par)} : ${whyNot(a.par)}.`); continue; }
      let found = false;
      for (const s of list) {
        const cur = now()[s];
        const item = cur.find((o) => o.ex.id === a.exo);
        if (!item) continue;
        found = true;
        if (type === 'remplacer' && cur.some((o) => o.ex.id === a.par)) continue; // déjà dans la séance
        const par = byId(a.par);
        if (item.slot >= AJOUT_SLOT) {
          // Exercice ajouté par le coach : on le retire (ou remplace) dans la liste des ajouts.
          const l = coach.ajouts[s] || [];
          const k = item.slot - AJOUT_SLOT;
          delete choix[`${s}:${item.slot}`];
          if (type === 'remplacer') l[k] = a.par; else l.splice(k, 1);
          coach.ajouts[s] = l;
        } else if (type === 'remplacer' && par.muscle === item.ex.muscle) {
          choix[`${s}:${item.slot}`] = a.par; // même muscle : comme le menu de l'app
        } else {
          coach.retires = [...new Set([...coach.retires, `${s}:${item.slot}`])];
          if (type === 'remplacer') coach.ajouts[s] = [...(coach.ajouts[s] || []), a.par];
        }
      }
      if (!found) refus.push(`${nomOf(a.exo)} n'est dans aucune des séances visées.`);
    } else if (type === 'ajouter') {
      const list = targets(a.seance, q);
      if (!list) { refus.push(`Séance « ${clip(a.seance, 10)} » inconnue.`); continue; }
      if (!ok(byId(a.exo))) { refus.push(`Pas d'ajout de ${nomOf(a.exo)} : ${whyNot(a.exo)}.`); continue; }
      for (const s of list) {
        const cur = now()[s];
        if (cur.some((o) => o.ex.id === a.exo)) continue;
        if ((coach.ajouts[s] || []).length >= MAX_AJOUTS || cur.length >= MAX_EXOS) {
          refus.push(`Séance ${s} : pas d'ajout de ${nomOf(a.exo)}, la séance est déjà complète (${MAX_AJOUTS} ajouts ou ${MAX_EXOS} exercices au plus).`);
          continue;
        }
        coach.ajouts[s] = [...(coach.ajouts[s] || []), a.exo];
      }
    } else if (type === 'reinitialiser') {
      coach.retires = [];
      coach.ajouts = {};
    } else {
      refus.push(`Action « ${clip(type, 20)} » inconnue, ignorée.`);
    }
  }

  // Résumé = différence réelle entre les séances avant et après, pas ce que l'IA a dit.
  const after = now();
  const lignes = [...blessuresLignes];
  for (const s of cycleOf(q)) {
    const ids = (l) => l.map((o) => o.ex.id);
    const moins = ids(before[s]).filter((id) => !ids(after[s]).includes(id));
    const plus = ids(after[s]).filter((id) => !ids(before[s]).includes(id));
    if (!moins.length && !plus.length) continue;
    const parts = [...moins.map((id) => `− ${nomOf(id)}`), ...plus.map((id) => `+ ${nomOf(id)}`)];
    lignes.push(`${SEANCES[s].titre} : ${parts.join(', ')}`);
  }
  const changed = JSON.stringify(coach) !== JSON.stringify(coachOf(settings)) || JSON.stringify(choix) !== JSON.stringify(settings.muscuChoix || {});
  return { coach, muscuChoix: choix, lignes, refus, changed };
}

// Ce qu'il faut garder pour annuler : l'état des deux réglages avant le changement.
export const snapshot = (settings) => ({
  coach: settings.coach === undefined ? null : structuredClone(settings.coach),
  muscuChoix: settings.muscuChoix === undefined ? null : structuredClone(settings.muscuChoix),
});
export function restore(settings, snap) {
  if (snap.coach === null) delete settings.coach; else settings.coach = structuredClone(snap.coach);
  if (snap.muscuChoix === null) delete settings.muscuChoix; else settings.muscuChoix = structuredClone(snap.muscuChoix);
}

// Le dernier changement encore annulable (on n'annule que le plus récent, pour ne jamais
// défaire en silence un changement fait après lui).
export const lastUndoable = (chat = []) => {
  for (let i = chat.length - 1; i >= 0; i--) {
    if (chat[i].annuler && !chat[i].annule) return i; // les plus récents sont déjà annulés
  }
  return -1;
};

// Pourquoi le coach n'a pas répondu (rien n'a changé dans le programme).
export function coachFailure(code, when = null) {
  switch (code) {
    case 'quota': return `Coach indisponible : le quota gratuit de l'IA est épuisé pour aujourd'hui (commun à tous les comptes Foulée).${when ? ` Il reprend ${when}.` : ''} Ton programme n'a pas changé.`;
    case 'limite': return `Coach indisponible : tu as utilisé tes messages du jour.${when ? ` Reprise ${when}.` : ''} Ton programme n'a pas changé.`;
    case 'horsligne': return "Pas de connexion : le coach n'a pas reçu ton message. Ton programme n'a pas changé.";
    case 'nonconnecte': return 'Connecte-toi à ton compte (Profil > Mon compte) pour parler au coach.';
    default: return "Coach indisponible pour l'instant : l'IA ne répond pas. Ton programme n'a pas changé. Réessaie dans quelques minutes.";
  }
}

// --- Conversations ------------------------------------------------------------
// coachChat reste la conversation en cours (format inchangé). Les anciennes vont dans
// coachArchives (optionnel) : [{ id, debut, fin, messages }], la plus récente d'abord.
// On n'y garde pas de quoi annuler : seul un changement de la conversation en cours s'annule.
export const KEEP_ARCHIVES = 12;

export const conversationTitle = (messages = []) => {
  const first = messages.find((m) => m.role === 'user' && m.text);
  return first ? clip(first.text, 70) + (clip(first.text, 999).length > 70 ? '…' : '') : 'Conversation';
};

// Range la conversation en cours et en ouvre une vide. Ne fait rien si elle est vide.
export function newConversation(d, now = Date.now()) {
  const chat = (d.coachChat || []).filter((m) => m && m.text);
  if (!chat.length) return false;
  const messages = chat.map(({ annuler, ...m }) => m);
  const archive = { id: `c${now.toString(36)}`, debut: messages[0].at || now, fin: messages.at(-1).at || now, messages };
  d.coachArchives = [archive, ...(Array.isArray(d.coachArchives) ? d.coachArchives : [])].slice(0, KEEP_ARCHIVES);
  d.coachChat = [];
  return true;
}

// --- Bulle --------------------------------------------------------------------
// Position gardée sur l'appareil : un bord (gauche ou droite) et une hauteur en fraction de
// l'écran, pour rester au même endroit si l'écran tourne ou change de taille.
// Lâchée : aimantée au bord le plus proche, jamais sous la barre d'onglets ni hors de l'écran.
export function snapBubble(x, y, { w, h, size = 56, top = 8, bottom = 96 }) {
  const side = x + size / 2 < w / 2 ? 'left' : 'right';
  const maxY = Math.max(top, h - bottom - size);
  const cy = Math.min(maxY, Math.max(top, y));
  return { side, y: h > 0 ? Math.round((cy / h) * 1000) / 1000 : 0.6 };
}
export function bubbleTop(pos, { h, size = 56, top = 8, bottom = 96 }) {
  const y = (Number.isFinite(pos?.y) ? pos.y : 0.62) * h;
  return Math.min(Math.max(top, h - bottom - size), Math.max(top, y));
}
