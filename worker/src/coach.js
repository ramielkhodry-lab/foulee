// Chat avec le coach : Workers AI (Llama 3.3 70B, palier gratuit partagé avec les conseils).
// L'IA répond en texte et propose des actions structurées. Le serveur ne vérifie que leur
// forme ; c'est l'app qui les valide contre le catalogue, le matériel et les blessures
// avant de les appliquer (public/js/coach.js), avec un bouton Annuler.

import { MODEL, IaError, nextReset } from './ia.js';

// Par personne et par jour, séparé des conseils après bilan.
export const COACH_DAILY = 20;
const MAX_CONTEXT = 9000;
const MAX_MSG = 1200;
const TYPES = ['blessure', 'guerison', 'retirer', 'remplacer', 'ajouter', 'reinitialiser'];
const ZONES = ['epaule', 'coude', 'poignet', 'dos', 'hanche', 'genou', 'cheville'];

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const isQuota = (e) => /4006|daily free allocation|neurons/i.test(String(e?.message || e));

export function cleanCoachInput(body = {}) {
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && clip(m.text, MAX_MSG))
    .slice(-10)
    .map((m) => ({ role: m.role, content: clip(m.text, MAX_MSG) }));
  if (!messages.length || messages.at(-1).role !== 'user') return null;
  return { messages, contexte: String(body.contexte ?? '').slice(0, MAX_CONTEXT) };
}

export const SYSTEM = `Tu es le coach de Foulée, une app de course à pied, natation et musculation pour débutants. Tu parles avec la personne et tu peux modifier ses séances de musculation.
Règles :
- Tutoie, français simple, phrases courtes. Réponse de 600 caractères au plus.
- Tu ne modifies que la musculation, avec les actions ci-dessous. Tu ne changes jamais la course (palier, durée) ni la natation : si on te le demande, explique que le palier de course se règle dans Programme et suit ses bilans.
- Exercices : uniquement des id du « Catalogue » fourni. N'invente aucun exercice, aucun id.
- Blessure ou douleur décrite (tendinite, entorse, douleur qui dure) : ajoute une action "blessure" avec la zone, et écris une seule phrase qui conseille de faire voir ça par un kiné ou un médecin, sans faire la morale. Aucun diagnostic. L'app retire alors toute seule tous les exercices qui sollicitent cette zone : inutile de les retirer un par un.
- Une zone blessée : n'ajoute jamais un exercice dont les {zones sollicitées} la contiennent.
- Renforcer le bas du corps pour la course : fessiers, ischios, quadriceps, mollets, gainage, choisis dans le catalogue.
- 3 ajouts au plus par séance. Ne propose une action que si la personne la demande ou l'accepte clairement dans son message.
- Dans "reponse", dis ce que tu changes et pourquoi ; l'app affiche ensuite le détail exact de ce qui a été appliqué.
- Pas de formule creuse, pas de félicitations génériques. N'invente aucun chiffre.
Actions possibles (champ "actions", liste, vide si rien à changer) :
{"type":"blessure","zone":"epaule|coude|poignet|dos|hanche|genou|cheville","cote":"gauche|droite|les deux","note":"tendinite"}
{"type":"guerison","zone":"epaule"}
{"type":"retirer","seance":"A","exo":"id"}
{"type":"remplacer","seance":"A","exo":"id actuel","par":"id du catalogue"}
{"type":"ajouter","seance":"A|B|toutes","exo":"id du catalogue"}
{"type":"reinitialiser"}  (remet les séances par défaut, garde les blessures)
"dos" = bas du dos. "seance" = la lettre d'une séance actuelle, ou "toutes".
Réponds uniquement avec ce JSON, sans texte autour : {"reponse":"...","actions":[...]}`;

export function buildCoachMessages(input) {
  return [
    { role: 'system', content: `${SYSTEM}\n\nPROFIL ET SÉANCES :\n${input.contexte}` },
    ...input.messages,
  ];
}

// Réponse du modèle → { reponse, actions } dont la forme est sûre, ou null.
export function parseCoach(out) {
  const raw = typeof out?.response === 'object' && out.response ? out.response : out?.response ?? out;
  let obj = raw;
  if (typeof raw === 'string') {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { obj = JSON.parse(m[0]); } catch { return null; }
  }
  const reponse = clip(obj?.reponse, 900);
  if (reponse.length < 2) return null;
  const actions = (Array.isArray(obj.actions) ? obj.actions : [])
    .filter((a) => a && TYPES.includes(a.type))
    .slice(0, 8)
    .map((a) => {
      const x = { type: a.type };
      if (a.zone !== undefined) x.zone = ZONES.includes(a.zone) ? a.zone : clip(a.zone, 30);
      for (const k of ['cote', 'note', 'seance', 'exo', 'par']) if (a[k] !== undefined && a[k] !== null) x[k] = clip(a[k], k === 'note' ? 60 : 40);
      return x;
    });
  return { reponse, actions };
}

export async function coachIA(env, userId, body, t = Date.now()) {
  if (!env.AI) throw new IaError('indisponible', 'IA non configurée sur le serveur');
  const input = cleanCoachInput(body);
  if (!input) throw new IaError('indisponible', 'Message vide');
  // Compteur à part des conseils : même table, jour préfixé (pas de migration).
  const row = await env.DB.prepare(
    'INSERT INTO ai_usage (user_id, day, n) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET n = n + 1 RETURNING n',
  ).bind(userId, `coach:${utcDay(t)}`).first();
  if ((row?.n ?? 1) > COACH_DAILY) throw new IaError('limite', `Limite de ${COACH_DAILY} messages au coach par jour atteinte`, nextReset(t));
  let out;
  try {
    out = await env.AI.run(MODEL, { messages: buildCoachMessages(input), max_tokens: 700, temperature: 0.3 });
  } catch (e) {
    if (isQuota(e)) throw new IaError('quota', 'Quota gratuit de l’IA épuisé pour aujourd’hui', nextReset(t));
    console.error('Coach', e);
    throw new IaError('indisponible', 'L’IA ne répond pas');
  }
  const res = parseCoach(out);
  if (!res) throw new IaError('indisponible', 'Réponse de l’IA illisible');
  return { ...res, model: MODEL.split('/').pop(), at: t };
}
