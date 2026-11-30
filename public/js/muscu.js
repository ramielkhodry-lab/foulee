// Musculation : bibliothèque d'exercices par muscle, séances A/B (ou haut/bas) et
// progression de la charge à partir de ce qui a été noté. Comme pour la course,
// rien n'est stocké : le programme se recalcule depuis l'historique.

// Matériel : machine et poulie = salle ; barre = salle (ou maison équipée) ;
// halteres = maison avec haltères ; elastique = élastiques de résistance (sans charge
// en kg : on progresse en répétitions puis en passant à l'élastique plus dur) ;
// corps = poids du corps, partout.
// pas = la plus petite hausse de charge réaliste (kg).
// besoin : ce qu'il faut en plus (affiché avant la séance). salle : seulement en salle,
// même au poids du corps (barre de traction).
const E = (id, nom, muscle, materiel, pas = 0, unite = 'reps', extra = {}) => ({ id, nom, muscle, materiel, pas, unite, ...extra });

export const EXERCICES = [
  E('presse-pec', 'Presse pectorale', 'pectoraux', 'machine', 5),
  E('dev-couche', 'Développé couché à la barre', 'pectoraux', 'barre', 2.5),
  E('dev-couche-h', 'Développé couché haltères', 'pectoraux', 'halteres', 2, 'reps', { besoin: 'un banc' }),
  E('ecarte-poulie', 'Écarté à la poulie', 'pectoraux', 'poulie', 2.5),
  E('pompes', 'Pompes', 'pectoraux', 'corps'),
  E('pompes-elastique', 'Pompes avec élastique dans le dos (tenu sous les mains)', 'pectoraux', 'elastique'),
  // En fin de groupe : n'est jamais l'exercice par défaut, les programmes existants ne bougent pas.
  E('dev-sol-h', 'Développé au sol haltères (allongé par terre, sans banc)', 'pectoraux', 'halteres', 2),

  E('tirage-vertical', 'Tirage vertical', 'dos', 'machine', 5),
  E('rowing-assis', 'Rowing assis', 'dos', 'machine', 5),
  E('rowing-h', 'Rowing haltère à un bras', 'dos', 'halteres', 2),
  E('rowing-elastique', 'Rowing à l\'élastique (assis, élastique autour des pieds)', 'dos', 'elastique'),
  E('ecarte-elastique', 'Écartés à l\'élastique bras tendus (devant la poitrine)', 'dos', 'elastique'),
  E('rowing-barre', 'Rowing à la barre', 'dos', 'barre', 2.5),
  E('superman', 'Superman au sol', 'dos', 'corps'),
  E('ytw', 'Y-T-W allongé sur le ventre (bras en Y, en T, en W)', 'dos', 'corps'),
  E('tractions', 'Tractions (barre fixe ou machine assistée)', 'dos', 'corps', 0, 'reps', { salle: true, besoin: 'une barre de traction' }),

  E('dev-epaules-m', 'Développé épaules à la machine', 'épaules', 'machine', 5),
  E('dev-militaire-h', 'Développé épaules haltères', 'épaules', 'halteres', 2),
  E('elevations', 'Élévations latérales haltères', 'épaules', 'halteres', 1),
  E('face-pull', 'Face pull à la poulie', 'épaules', 'poulie', 2.5),
  E('elevations-elastique', 'Élévations latérales à l\'élastique (pied dessus)', 'épaules', 'elastique'),
  E('dev-epaules-elastique', 'Développé épaules à l\'élastique (pieds dessus)', 'épaules', 'elastique'),
  E('pompes-piquees', 'Pompes piquées', 'épaules', 'corps'),

  E('presse-cuisses', 'Presse à cuisses', 'quadriceps', 'machine', 10),
  E('leg-extension', 'Leg extension', 'quadriceps', 'machine', 5),
  E('squat', 'Squat à la barre', 'quadriceps', 'barre', 2.5),
  E('goblet', 'Goblet squat (haltère contre la poitrine)', 'quadriceps', 'halteres', 2),
  E('fentes-h', 'Fentes haltères', 'quadriceps', 'halteres', 2),
  E('squat-elastique', 'Squat à l\'élastique (pieds dessus, élastique sur les épaules)', 'quadriceps', 'elastique'),
  E('squat-corps', 'Squat au poids du corps', 'quadriceps', 'corps'),
  E('fentes', 'Fentes au poids du corps', 'quadriceps', 'corps'),

  E('leg-curl', 'Leg curl', 'ischios et fessiers', 'machine', 5),
  E('hip-thrust', 'Hip thrust à la barre', 'ischios et fessiers', 'barre', 5),
  E('sdt-jt-h', 'Soulevé de terre jambes tendues haltères', 'ischios et fessiers', 'halteres', 2),
  E('sdt-elastique', 'Soulevé de terre jambes tendues à l\'élastique (pieds dessus)', 'ischios et fessiers', 'elastique'),
  E('pont-fessier', 'Pont fessier', 'ischios et fessiers', 'corps'),

  E('mollets-m', 'Mollets debout à la machine', 'mollets', 'machine', 5),
  E('mollets-h', 'Mollets sur une marche avec haltère', 'mollets', 'halteres', 2, 'reps', { besoin: 'une marche d\'escalier' }),
  E('mollets-marche', 'Mollets sur une marche', 'mollets', 'corps', 0, 'reps', { besoin: 'une marche d\'escalier' }),

  E('curl-pupitre', 'Curl pupitre à la machine', 'biceps', 'machine', 2.5),
  E('curl-h', 'Curl haltères', 'biceps', 'halteres', 1),
  E('curl-marteau', 'Curl marteau haltères (paumes face à face)', 'biceps', 'halteres', 1),
  E('curl-elastique', 'Curl à l\'élastique (pieds dessus)', 'biceps', 'elastique'),
  E('curl-poulie', 'Curl à la poulie', 'biceps', 'poulie', 2.5),
  E('curl-serviette', 'Curl isométrique à la serviette (pied dessus, tirer et tenir)', 'biceps', 'corps', 0, 's', { besoin: 'une serviette' }),

  E('ext-poulie', 'Extension triceps à la poulie haute', 'triceps', 'poulie', 2.5),
  E('dips-m', 'Dips à la machine', 'triceps', 'machine', 5),
  E('ext-h', 'Extension haltère au-dessus de la tête', 'triceps', 'halteres', 1),
  E('ext-elastique', 'Extension triceps à l\'élastique au-dessus de la tête (pied dessus)', 'triceps', 'elastique'),
  E('dips-banc', 'Dips sur un banc ou une chaise', 'triceps', 'corps', 0, 'reps', { besoin: 'une chaise stable ou un banc' }),

  E('crunch-m', 'Crunch à la machine', 'abdos', 'machine', 5),
  E('releves', 'Relevés de jambes allongé', 'abdos', 'corps'),
  E('gainage', 'Gainage (planche)', 'abdos', 'corps', 0, 's'),

  // Ajoutés pour le coach (bas du corps et tronc sans les bras). En fin de liste : jamais
  // l'exercice par défaut d'une séance, les programmes existants ne bougent pas.
  E('pont-1j', 'Pont fessier sur une jambe', 'ischios et fessiers', 'corps'),
  E('abduction-cote', 'Abduction de hanche allongé sur le côté (jambe du dessus monte)', 'ischios et fessiers', 'corps'),
  E('pont-elastique', 'Pont fessier avec élastique au-dessus des genoux', 'ischios et fessiers', 'elastique'),
  E('pas-chasses-elastique', 'Pas chassés avec élastique aux chevilles', 'ischios et fessiers', 'elastique'),
  E('fentes-arriere', 'Fentes arrière au poids du corps', 'quadriceps', 'corps'),
  E('step-up', 'Montée sur une marche (step-up)', 'quadriceps', 'corps', 0, 'reps', { besoin: 'une marche d\'escalier' }),
  E('chaise', 'Chaise contre un mur', 'quadriceps', 'corps', 0, 's'),
  E('mollets-1j', 'Mollets sur une jambe (sur une marche)', 'mollets', 'corps', 0, 'reps', { besoin: 'une marche d\'escalier' }),
  E('dead-bug', 'Dead bug jambes seules (sur le dos, bras posés au sol)', 'abdos', 'corps'),
];

// Zones du corps sollicitées par chaque exercice. Une blessure déclarée au coach
// (settings.coach.blessures) retire des séances tout exercice qui sollicite sa zone,
// quel que soit le côté : un exercice à deux bras sollicite les deux épaules.
export const ZONES = { epaule: 'épaule', coude: 'coude', poignet: 'poignet', dos: 'bas du dos', hanche: 'hanche', genou: 'genou', cheville: 'cheville' };
const EP = 'epaule'; const CO = 'coude'; const PO = 'poignet'; const DO = 'dos'; const HA = 'hanche'; const GE = 'genou'; const CH = 'cheville';
const ZONES_EXO = {
  'presse-pec': [EP, CO], 'dev-couche': [EP, CO, PO], 'dev-couche-h': [EP, CO, PO], 'ecarte-poulie': [EP], pompes: [EP, CO, PO], 'pompes-elastique': [EP, CO, PO], 'dev-sol-h': [EP, CO, PO],
  'tirage-vertical': [EP, CO], 'rowing-assis': [EP, CO], 'rowing-h': [EP, CO], 'rowing-elastique': [EP, CO], 'ecarte-elastique': [EP], 'rowing-barre': [EP, CO, DO], superman: [DO, EP], ytw: [EP], tractions: [EP, CO, PO],
  'dev-epaules-m': [EP, CO], 'dev-militaire-h': [EP, CO], elevations: [EP], 'face-pull': [EP], 'elevations-elastique': [EP], 'dev-epaules-elastique': [EP, CO], 'pompes-piquees': [EP, CO, PO],
  'presse-cuisses': [GE, HA], 'leg-extension': [GE], squat: [GE, HA, DO, EP], goblet: [GE, HA], 'fentes-h': [GE, HA], 'squat-elastique': [GE, HA, EP], 'squat-corps': [GE, HA], fentes: [GE, HA],
  'leg-curl': [GE], 'hip-thrust': [HA, DO], 'sdt-jt-h': [DO, HA], 'sdt-elastique': [DO, HA], 'pont-fessier': [HA],
  'mollets-m': [CH], 'mollets-h': [CH], 'mollets-marche': [CH],
  'curl-pupitre': [CO, PO], 'curl-h': [CO, PO], 'curl-marteau': [CO, PO], 'curl-elastique': [CO, PO], 'curl-poulie': [CO, PO], 'curl-serviette': [CO, PO],
  'ext-poulie': [CO], 'dips-m': [EP, CO], 'ext-h': [EP, CO], 'ext-elastique': [EP, CO], 'dips-banc': [EP, CO, PO],
  'crunch-m': [], releves: [DO, HA], gainage: [EP, CO],
  'pont-1j': [HA], 'abduction-cote': [HA], 'pont-elastique': [HA], 'pas-chasses-elastique': [HA, GE], 'fentes-arriere': [GE, HA], 'step-up': [GE, HA], chaise: [GE], 'mollets-1j': [CH], 'dead-bug': [],
};
export const zonesOf = (ex) => ZONES_EXO[ex?.id] || [];
// Zones à ménager d'après les blessures notées par le coach (champ optionnel).
export const zonesBloquees = (coach) => [...new Set((coach?.blessures || []).map((b) => b?.zone).filter((z) => ZONES[z]))];
export const sollicite = (ex, zones) => zonesOf(ex).some((z) => zones.includes(z));
export const MUSCLES = [...new Set(EXERCICES.map((e) => e.muscle))];
export const byId = (id) => EXERCICES.find((e) => e.id === id);
// Sans charge en kg à noter : poids du corps et élastiques.
export const sansCharge = (x) => x?.materiel === 'corps' || x?.materiel === 'elastique';

// Où l'on s'entraîne → matériel disponible, du plus guidé au plus libre.
export const LIEUX = {
  salle: { label: 'En salle', detail: 'machines, poulies, barres et haltères', materiel: ['machine', 'poulie', 'barre', 'halteres', 'corps'] },
  halteres: { label: 'À la maison avec des haltères', materiel: ['halteres', 'corps'] },
  corps: { label: 'À la maison sans matériel', detail: 'poids du corps', materiel: ['corps'] },
};
// Matériel en plus du lieu (réglage settings.materiel, optionnel) : il ajoute des
// exercices aux menus « même muscle » sans changer les exercices par défaut du programme.
export const MATERIEL_PLUS = { halteres: 'Haltères', elastique: 'Élastiques' };
const plus = (extra) => (Array.isArray(extra) ? extra.filter((m) => MATERIEL_PLUS[m]) : []);

// Objectif → séries, fourchette de répétitions, repos.
export const GOALS_MUSCU = {
  muscle: { label: 'Prendre du muscle', series: 3, min: 8, max: 12, repos: 90 },
  tonus: { label: 'Me raffermir, perdre du gras', series: 3, min: 12, max: 15, repos: 60 },
  force: { label: 'Gagner en force', series: 4, min: 5, max: 8, repos: 150 },
};
export const NIVEAUX_MUSCU = {
  debutant: { label: 'Je débute' },
  reprise: { label: 'Je reprends après une pause' },
  regulier: { label: 'Je pratique régulièrement' },
};
// Débutant ou reprise : une série de moins pendant les 4 premières séances, le temps que le corps s'habitue.
const ADAPTATION = 4;

// Séances : une liste de muscles ; la variante choisit le 1er ou le 2e exercice du muscle.
export const SEANCES = {
  A: { titre: 'Corps entier A', slots: [['quadriceps', 0], ['pectoraux', 0], ['dos', 0], ['épaules', 0], ['ischios et fessiers', 0], ['abdos', 0]] },
  B: { titre: 'Corps entier B', slots: [['ischios et fessiers', 1], ['dos', 1], ['pectoraux', 1], ['quadriceps', 1], ['biceps', 0], ['triceps', 0]] },
  H: { titre: 'Haut du corps', slots: [['pectoraux', 0], ['dos', 0], ['épaules', 0], ['dos', 1], ['biceps', 0], ['triceps', 0]] },
  L: { titre: 'Bas du corps', slots: [['quadriceps', 0], ['ischios et fessiers', 0], ['quadriceps', 1], ['mollets', 0], ['abdos', 0]] },
};

// Exercices du muscle faisables avec le matériel du lieu (+ matériel en plus), une barre de traction = salle.
// coach (optionnel) : les exercices qui sollicitent une zone blessée sont exclus.
export const alternatives = (muscle, lieu = 'salle', extra = [], coach = null) => {
  const l = LIEUX[lieu] ? lieu : 'salle';
  const dispo = [...LIEUX[l].materiel, ...plus(extra)];
  const zones = zonesBloquees(coach);
  return EXERCICES.filter((e) => e.muscle === muscle && dispo.includes(e.materiel) && (!e.salle || l === 'salle') && !sollicite(e, zones));
};
// Tous les exercices faisables avec ce matériel, sans zone blessée (catalogue du coach).
export const faisables = (lieu = 'salle', extra = [], coach = null) => MUSCLES.flatMap((m) => alternatives(m, lieu, extra, coach));

// Exercice d'une case de séance : le choix de la personne s'il existe (matériel en plus compris),
// sinon le n-ième disponible avec le matériel du lieu seul (le programme par défaut ne bouge pas).
export function slotExercise(seance, i, lieu = 'salle', choix = {}, extra = []) {
  const [muscle, variante] = SEANCES[seance].slots[i];
  const chosen = alternatives(muscle, lieu, extra).find((e) => e.id === choix[`${seance}:${i}`]);
  const list = alternatives(muscle, lieu);
  return chosen || list[Math.min(variante, list.length - 1)] || null;
}

const sortByDate = (list) => [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)));
const muscuSessions = (history) => sortByDate(history.filter((h) => h.sport === 'muscu' && h.exercices?.length));
const hasPain = (h) => Boolean(h.douleur && h.douleur.trim());
const fmtKg = (kg) => `${String(kg).replace('.', ',')} kg`;

// Charge et objectif de la prochaine fois pour un exercice (double progression) :
// - toutes les séries au haut de la fourchette → on ajoute le plus petit pas de charge ;
// - une série sous le bas de la fourchette → même charge, on vise le bas ;
// - sinon même charge, une répétition de plus par série.
// Poids du corps : on monte la fourchette de 2 répétitions (ou 10 s) quand tout est fait.
export function nextLoad(ex, history, goal) {
  const lastSession = muscuSessions(history).reverse().find((h) => h.exercices.some((x) => x.id === ex.id && x.reps?.some((r) => r > 0)));
  const last = lastSession?.exercices.find((x) => x.id === ex.id);
  const min = ex.unite === 's' ? 30 : goal.min;
  const max = ex.unite === 's' ? 45 : goal.max;
  const unit = ex.unite === 's' ? 's' : 'répétitions';
  if (!last) {
    if (ex.materiel === 'corps') return { poids: null, min, max, reason: `Premier essai : fais ce que tu peux, sans dépasser ${max} ${unit}.` };
    if (ex.materiel === 'elastique') return { poids: null, min, max, reason: `Premier essai : prends l'élastique avec lequel tu fais ${max} ${unit} en gardant 2 en réserve.` };
    return { poids: null, min, max, reason: `Premier essai : prends une charge que tu peux soulever ${max} fois en gardant 2 répétitions en réserve.` };
  }
  const done = last.reps.map((r) => Number(r) || 0); // série non faite = 0
  if (ex.materiel === 'elastique') {
    // Pas de kg : tout au haut de la fourchette → élastique plus dur, même fourchette.
    if (done.every((r) => r >= max)) return { poids: null, min, max, reason: `Toutes tes séries à ${max} ${unit} la dernière fois : passe à l'élastique plus dur.` };
    if (done.some((r) => r < min)) return { poids: null, min, max, reason: `Moins de ${min} ${unit} sur une série : garde le même élastique.` };
    return { poids: null, min, max, reason: `Même élastique : vise ${max} ${unit} sur chaque série.` };
  }
  if (ex.materiel === 'corps') {
    // On repart de la fourchette visée la dernière fois.
    const lmin = last.min || min;
    const lmax = last.max || max;
    if (done.every((r) => r >= lmax)) {
      const step = ex.unite === 's' ? 10 : 2;
      return { poids: null, min: lmin + step, max: lmax + step, reason: `Tout fait la dernière fois : +${step} ${ex.unite === 's' ? 's' : 'répétitions'}.` };
    }
    return { poids: null, min: lmin, max: lmax, reason: 'Même objectif : vise le haut de la fourchette sur chaque série.' };
  }
  const poids = Number(last.poids) || null;
  if (!poids) return { poids: null, min, max, reason: 'Charge non notée la dernière fois : note-la cette fois pour que la suite s’adapte.' };
  if (hasPain(lastSession)) return { poids, min, max, reason: `Douleur notée la dernière fois : on garde ${fmtKg(poids)}, sans forcer.` };
  if (done.every((r) => r >= max)) {
    const next = Math.round((poids + ex.pas) * 10) / 10;
    return { poids: next, min, max, reason: `Toutes tes séries à ${max} répétitions avec ${fmtKg(poids)} : on passe à ${fmtKg(next)}.` };
  }
  if (done.some((r) => r < min)) return { poids, min, max, reason: `Moins de ${min} répétitions sur une série : on garde ${fmtKg(poids)}.` };
  return { poids, min, max, reason: `Même charge (${fmtKg(poids)}) : une répétition de plus par série.` };
}

// Séance qui suit la dernière faite : A ↔ B (jusqu'à 3 jours par semaine), haut ↔ bas au-delà.
export function nextSeance(history, joursParSemaine) {
  const last = muscuSessions(history).at(-1);
  return followingSeance(last?.seance, joursParSemaine);
}
export function followingSeance(seance, joursParSemaine) {
  const cycle = joursParSemaine >= 4 ? ['H', 'L'] : ['A', 'B'];
  return cycle[(cycle.indexOf(seance) + 1) % cycle.length];
}

// Exercices ajoutés par le coach : cases numérotées à partir de 100 (les cases du programme
// vont de 0 à 5), pour que le choix « même muscle » (settings.muscuChoix) marche aussi sur elles.
export const AJOUT_SLOT = 100;

// Exercices d'une séance une fois appliqués les changements du coach (settings.coach, optionnel) :
// cases retirées, exercice sollicitant une zone blessée remplacé par un autre du même muscle
// (ou retiré s'il n'y en a pas), exercices ajoutés en fin de séance.
export function seanceExercises(seance, lieu = 'salle', choix = {}, extra = [], coach = null) {
  const zones = zonesBloquees(coach);
  const retires = new Set(Array.isArray(coach?.retires) ? coach.retires : []);
  const out = [];
  const ecartes = [];
  SEANCES[seance].slots.forEach(([muscle], i) => {
    if (retires.has(`${seance}:${i}`)) return;
    let ex = slotExercise(seance, i, lieu, choix, extra);
    if (ex && sollicite(ex, zones)) {
      ecartes.push(ex);
      ex = alternatives(muscle, lieu, extra, coach)[0] || null;
    }
    if (ex && !out.some((o) => o.ex.id === ex.id)) out.push({ slot: i, ex });
  });
  const ajouts = Array.isArray(coach?.ajouts?.[seance]) ? coach.ajouts[seance] : [];
  ajouts.forEach((id, k) => {
    const base = byId(id);
    if (!base) return;
    const slot = AJOUT_SLOT + k;
    const ex = alternatives(base.muscle, lieu, extra, coach).find((e) => e.id === choix[`${seance}:${slot}`])
      || (alternatives(base.muscle, lieu, extra, coach).some((e) => e.id === id) ? base : null);
    if (ex && !out.some((o) => o.ex.id === ex.id)) out.push({ slot, ex });
  });
  return { list: out, ecartes };
}

// Détail d'une séance de musculation pour ce profil.
export function muscuPlan(seance, history, q = {}, choix = {}, extra = [], coach = null) {
  const goal = GOALS_MUSCU[q.objectifMuscu] || GOALS_MUSCU.muscle;
  const lieu = LIEUX[q.lieu] ? q.lieu : 'salle';
  const adapting = q.niveauMuscu !== 'regulier' && muscuSessions(history).length < ADAPTATION;
  const series = Math.max(2, goal.series - (adapting ? 1 : 0));
  const { list } = seanceExercises(seance, lieu, choix, extra, coach);
  const exercices = list.map(({ slot, ex }) => ({ slot, ...ex, series, ...nextLoad(ex, history, goal) }));
  const zones = zonesBloquees(coach);
  const coachNote = zones.length ? ` Coach : ${zones.map((z) => ZONES[z]).join(', ')} à ménager, aucun exercice qui ${zones.length > 1 ? 'les' : 'la'} sollicite.` : '';
  return {
    coachNote: coachNote.trim() || undefined,
    seance,
    title: SEANCES[seance].titre,
    exercices,
    repos: goal.repos,
    adapting,
    reason: adapting
      ? `Séances d'adaptation (${muscuSessions(history).length + 1}/${ADAPTATION}) : ${series} séries au lieu de ${goal.series}, charges modérées.`
      : `${goal.label} : ${series} séries de ${goal.min} à ${goal.max} répétitions, ${goal.repos} s de repos.`,
  };
}

// Tonnage d'une séance notée : charge × répétitions, poids du corps exclu (non mesuré).
export const tonnage = (h) => (h.exercices || []).reduce((a, x) => a + (Number(x.poids) || 0) * (x.reps || []).reduce((s, r) => s + (Number(r) || 0), 0), 0);
