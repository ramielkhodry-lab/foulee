// Chat coach, serveur simulé : tendinite à l'épaule gauche → blessure notée, exercices d'épaule
// retirés, bas du corps ajouté, un ajout interdit refusé ; Annuler ; puis IA indisponible.
// Captures iPhone et Android : node test/e2e/coach.mjs <dossier>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const out = process.argv[2] || '/tmp';
const root = new URL('../../public/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  try {
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(await readFile(path));
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

const data = {
  owner: 'rami',
  profile: { prenom: 'Rami', questionnaire: { v: 1, answeredAt: 1, sports: ['course', 'muscu'], joursCourse: [1, 4], joursMuscu: [2, 6], lieu: 'halteres', objectifMuscu: 'muscle', niveauMuscu: 'reprise', objectifCourse: '10km', niveauCourse: 'debutant' } },
  sessions: [], settings: { son: 'musique', annonces: 'signaux', materiel: ['elastique'], muscuChoix: { 'A:1': 'dev-sol-h' } },
  history: [{ id: 'm1', sport: 'muscu', date: '2026-11-28', seance: 'B', exercices: [{ slot: 0, id: 'pont-fessier', reps: [12, 12] }] }],
};
const REPONSE = {
  reponse: "Je note ta tendinite à l'épaule gauche : plus aucun exercice qui la sollicite. Fais-la voir par un kiné pour savoir quand reprendre le haut du corps. J'ajoute du travail de fessiers et de jambes, utile pour ta course.",
  actions: [
    { type: 'blessure', zone: 'epaule', cote: 'gauche', note: 'tendinite' },
    { type: 'ajouter', seance: 'toutes', exo: 'pont-1j' },
    { type: 'ajouter', seance: 'A', exo: 'fentes-arriere' },
    { type: 'ajouter', seance: 'B', exo: 'mollets-1j' },
    { type: 'ajouter', seance: 'B', exo: 'gainage' }, // sollicite l'épaule : refusé par l'app
  ],
};
const devices = {
  iphone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36' },
};
const errors = [];
const check = (name, ok, msg) => { if (!ok) errors.push(`${name} : ${msg}`); };
const browser = await chromium.launch();
for (const [name, dev] of Object.entries(devices)) {
  const page = await browser.newPage({ ...dev, timezoneId: 'Europe/Paris', locale: 'fr-FR', serviceWorkers: 'block', reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2026-11-30T14:00:00') });
  page.on('pageerror', (e) => errors.push(`${name} : ${e.message}`));
  let mode = 'ok';
  const sent = [];
  await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const API_URL = 'https://api.test';" }));
  await page.route('https://api.test/**', async (r) => {
    const url = new URL(r.request().url());
    const reply = (body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    if (url.pathname === '/me/coach') {
      sent.push(JSON.parse(r.request().postData()));
      if (mode === 'panne') return reply({ error: 'L’IA ne répond pas', code: 'indisponible' }, 503);
      return reply({ ...REPONSE, model: 'llama-3.3-70b-instruct-fp8-fast', at: Date.now() });
    }
    if (url.pathname === '/me/data') return reply(r.request().method() === 'GET' ? { data: null } : { updatedAt: Date.now() });
    if (url.pathname === '/me/cardio/token') return reply({ enabled: false });
    return reply({ error: 'Introuvable' }, 404);
  });
  await page.addInitScript((d) => {
    if (localStorage.getItem('foulee.v1')) return;
    localStorage.setItem('foulee.token', 'jeton');
    localStorage.setItem('foulee.user', JSON.stringify({ id: 'rami', prenom: 'Rami' }));
    localStorage.setItem('foulee.v1', JSON.stringify(d));
  }, data);
  await page.goto(base);
  await page.click('#tabs [data-tab="programme"]');
  await page.waitForSelector('.coach-entry');
  await page.screenshot({ path: `${out}/${name}-1-programme.png` });
  await page.click('.coach-entry');
  await page.waitForSelector('#coachtext');
  await page.screenshot({ path: `${out}/${name}-2-coach-vide.png` });
  await page.fill('#coachtext', "J'ai une tendinite à l'épaule gauche. Adapte mon programme et renforce aussi le bas du corps pour la course.");
  await page.click('.chat-in button');
  await page.waitForSelector('.cchanges');
  await page.waitForTimeout(200);
  const txt = await page.textContent('#app');
  check(name, /Blessure notée : épaule gauche \(tendinite\)/.test(txt), 'blessure absente du résumé');
  check(name, /− Développé épaules haltères/.test(txt), 'retrait épaules absent');
  check(name, /\+ Pont fessier sur une jambe/.test(txt), 'ajout absent');
  check(name, /Pas d'ajout de Gainage : il sollicite ton épaule/.test(txt), 'refus du gainage absent');
  check(name, /kiné/.test(txt), 'rappel kiné absent');
  check(name, sent[0]?.contexte?.includes('dev-sol-h'), 'contexte sans les séances actuelles');
  await page.screenshot({ path: `${out}/${name}-3-changements.png`, fullPage: true });
  // Le programme suit : Avant de commencer / aperçu sans exercice d'épaule.
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('foulee.v1')).settings);
  check(name, st.coach?.blessures?.[0]?.zone === 'epaule', `réglage ${JSON.stringify(st.coach)}`);
  await page.click('[data-tab="programme"]');
  await page.waitForTimeout(200);
  const prog = await page.textContent('#app');
  check(name, !/Développé épaules haltères|Développé au sol|Pompes/.test(prog), 'exercice d\'épaule encore au programme');
  check(name, /Pont fessier sur une jambe/.test(prog), 'ajout absent du programme');
  const row = page.locator('.timeline details.plan-row', { hasText: 'Corps entier' }).first();
  await row.evaluate((el) => { el.open = true; el.scrollIntoView({ block: 'start' }); });
  check(name, /épaule à ménager/.test(await row.textContent()), 'note du coach absente de la séance');
  await page.screenshot({ path: `${out}/${name}-4-programme-apres.png` });
  // Annuler : tout revient comme avant.
  await page.click('.coach-entry');
  await page.$eval('[data-coachundo]', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('[data-coachundo]');
  await page.waitForTimeout(100);
  const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('foulee.v1')).settings);
  check(name, st2.coach === undefined && st2.muscuChoix['A:1'] === 'dev-sol-h', `annuler : ${JSON.stringify(st2)}`);
  check(name, /Annulé/.test(await page.textContent('#app')), 'mention Annulé absente');
  await page.screenshot({ path: `${out}/${name}-5-annule.png`, fullPage: true });
  // IA en panne : message clair, rien ne change.
  mode = 'panne';
  await page.fill('#coachtext', 'Et pour le dos ?');
  await page.click('.chat-in button');
  await page.waitForSelector('.cmsg-err');
  check(name, /Coach indisponible.*Ton programme n'a pas changé/.test(await page.textContent('.cmsg-err')), 'message de panne');
  const st3 = await page.evaluate(() => JSON.parse(localStorage.getItem('foulee.v1')).settings);
  check(name, st3.coach === undefined, 'programme changé malgré la panne');
  await page.screenshot({ path: `${out}/${name}-6-indisponible.png` });
  // Bulle : absente dans le chat, présente ailleurs ; glissée à gauche, sa place reste.
  check(name, await page.$eval('.coach-bulle', (b) => b.hidden), 'bulle visible dans le chat');
  await page.click('[data-coachback]');
  await page.click('#tabs [data-tab="accueil"]');
  await page.waitForTimeout(200);
  check(name, !(await page.$eval('.coach-bulle', (b) => b.hidden)), "bulle absente de l'accueil");
  await page.screenshot({ path: `${out}/${name}-7-bulle-droite.png` });
  const b0 = await page.$eval('.coach-bulle', (b) => b.getBoundingClientRect().toJSON());
  await page.mouse.move(b0.x + 28, b0.y + 28);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(b0.x + 28 - k * 25, b0.y + 28 - k * 22);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const b1 = await page.$eval('.coach-bulle', (b) => b.getBoundingClientRect().toJSON());
  check(name, b1.x < 30 && Math.abs(b1.y - (b0.y - 220)) < 3, `bulle pas aimantée à gauche (${JSON.stringify(b1)})`);
  check(name, (await page.textContent('#app')).includes('Bonjour'), 'le glisser a ouvert le chat');
  await page.screenshot({ path: `${out}/${name}-8-bulle-deplacee.png` });
  await page.reload();
  await page.waitForTimeout(400);
  const b2 = await page.$eval('.coach-bulle', (b) => b.getBoundingClientRect().toJSON());
  check(name, Math.abs(b2.x - b1.x) < 2 && Math.abs(b2.y - b1.y) < 2, 'place de la bulle perdue au rechargement');
  // Un toucher ouvre la conversation ; « Nouvelle conversation » range l'ancienne.
  await page.click('.coach-bulle');
  await page.waitForSelector('#coachtext');
  await page.click('.coach-tools [data-coachnew]');
  check(name, (await page.$$('.cmsg.user')).length === 0, 'nouvelle conversation pas vide');
  await page.click('[data-coachlist]');
  await page.waitForSelector('.conv-row');
  check(name, /tendinite à l'épaule gauche/.test(await page.textContent('.conv-list')), 'ancienne conversation absente de la liste');
  await page.screenshot({ path: `${out}/${name}-9-conversations.png` });
  await page.click('.conv-row');
  check(name, /conversation terminée/.test(await page.textContent('#app')) && (await page.$$('#coachtext')).length === 0, 'ancienne conversation pas en lecture seule');
  check(name, (await page.$$('[data-coachundo]')).length === 0, 'Annuler dans une ancienne conversation');
  await page.screenshot({ path: `${out}/${name}-10-ancienne.png` });
  await page.close();
}
await browser.close();
server.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('coach : ok');
