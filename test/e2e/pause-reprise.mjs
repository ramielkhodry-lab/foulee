// Reprise après des séances manquées : natation baissée d'office (Garder mon objectif),
// course baissée aussi, puis le coach répond à « faut-il baisser ? » et règle la natation.
// Captures iPhone et Android : node test/e2e/pause-reprise.mjs <dossier>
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


// Rami au 2 décembre (mercredi) : dernière natation le 4 novembre (3 mercredis manqués),
// dernière course le 14 novembre (5 courses manquées).
const data = {
  owner: 'rami',
  profile: { prenom: 'Rami', questionnaire: { v: 1, answeredAt: 1, sports: ['course', 'natation', 'muscu'], joursCourse: [1, 5], joursNatation: [3], joursMuscu: [2, 6], bassin: 25, lieu: 'halteres', objectifMuscu: 'muscle', niveauMuscu: 'reprise', objectifCourse: '10km', niveauCourse: 'debutant', niveauNatation: 16 } },
  sessions: [], settings: { son: 'musique', annonces: 'signaux', materiel: ['elastique'] },
  history: [
    { id: 's1', sport: 'natation', date: '2026-11-04T19:00:00', swim: { longueurs: 30, bassinM: 25 }, difficulte: 3, durationSec: 2400 },
    { id: 'r1', sport: 'course', date: '2026-11-14T09:00:00', level: 5, difficulte: 3, durationSec: 2100 },
    { id: 'm1', sport: 'muscu', date: '2026-11-29T10:00:00', seance: 'B', exercices: [{ slot: 0, id: 'pont-fessier', reps: [12, 12] }] },
  ],
};
const REPONSE = {
  reponse: "Oui, baisse. Après un mois sans nager, ton souffle et tes épaules ont perdu un peu. L'app t'a déjà mis 24 longueurs (80 % de tes 30) ; je descends à 20 pour cette reprise, à ton rythme habituel. Si ça passe bien, le programme remonte dès ton bilan.",
  actions: [{ type: 'natation', longueurs: 20 }],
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
  await page.clock.install({ time: new Date('2026-12-02T14:00:00') });
  page.on('pageerror', (e) => errors.push(`${name} : ${e.message}`));
  const sent = [];
  await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const API_URL = 'https://api.test';" }));
  await page.route('https://api.test/**', async (r) => {
    const url = new URL(r.request().url());
    const reply = (body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    if (url.pathname === '/me/coach') { sent.push(JSON.parse(r.request().postData())); return reply({ ...REPONSE, model: 'llama-3.3-70b-instruct-fp8-fast', at: Date.now() }); }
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
  await page.waitForSelector('.day-card.natation');
  const hero = page.locator('.day-card.natation');
  await hero.locator('.palier-ask').scrollIntoViewIfNeeded();
  const t1 = await hero.textContent();
  check(name, /24\s*longueurs/.test(t1), 'natation pas baissée à 24');
  check(name, /3 séances manquées en natation/.test(t1), 'raison absente');
  check(name, /Garder mon objectif \(28\)/.test(t1), 'bouton Garder absent');
  await page.evaluate(() => document.querySelector('.day-card.natation .palier-ask').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/${name}-1-natation-baissee.png` });
  await page.click('[data-nage^="maintenir|"]');
  await page.waitForTimeout(150);
  const t2 = await page.locator('.day-card.natation').textContent();
  check(name, /28\s*longueurs/.test(t2) && /Baisser plutôt à 24 longueurs/.test(t2), 'Garder mon objectif sans effet');
  await page.evaluate(() => document.querySelector('.day-card.natation .why-tips').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/${name}-2-objectif-garde.png` });
  await page.click('[data-nage^="ok|"]');
  await page.waitForTimeout(150);
  // Course de vendredi : baissée de 2 paliers (5 manquées), visible dans Programme.
  await page.click('#tabs [data-tab="programme"]');
  await page.waitForTimeout(200);
  const course = await page.evaluate(() => [...document.querySelectorAll('.palier-ask')].map((e) => e.textContent).join(' | '));
  const prog = await page.textContent('#app');
  check(name, /séances manquées en course/.test(prog), `course pas baissée : ${course.slice(0, 200)}`);
  // Coach : la question de Rami.
  await page.click('.coach-entry');
  await page.waitForSelector('#coachtext');
  await page.fill('#coachtext', "J'ai pas fait de natation depuis pratiquement 1 mois. Judicieux de garder le même objectif pour ma prochaine séance ou vaut mieux le revoir à la baisse ?");
  await page.click('.chat-in button');
  await page.waitForSelector('.cchanges');
  await page.waitForTimeout(200);
  const t3 = await page.textContent('#app');
  check(name, /Prochaine natation : 24 → 20 longueurs \(500 m\)/.test(t3), 'changement natation absent');
  check(name, /Longueurs autorisées : 4 à 32/.test(sent[0]?.contexte || ''), `contexte : ${(sent[0]?.contexte || '').slice(0, 400)}`);
  check(name, /il y a 28 jours/.test(sent[0]?.contexte || ''), 'dernière séance absente du contexte');
  await page.$eval('.cchanges', (el) => el.scrollIntoView({ block: 'end' }));
  await page.screenshot({ path: `${out}/${name}-3-coach.png` });
  await page.click('[data-coachback]');
  await page.click('#tabs [data-tab="accueil"]');
  await page.waitForSelector('.day-card.natation');
  const t4 = await page.locator('.day-card.natation').textContent();
  check(name, /20\s*longueurs/.test(t4) && /choisi avec le coach/.test(t4), 'accueil ne suit pas le coach');
  await page.evaluate(() => document.querySelector('.day-card.natation .why-tips').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/${name}-4-accueil-apres-coach.png` });
  // Annuler : retour à 24.
  await page.click('.coach-bulle');
  await page.waitForSelector('[data-coachundo]');
  await page.$eval('[data-coachundo]', (el) => el.scrollIntoView({ block: 'center' }));
  await page.click('[data-coachundo]');
  await page.waitForTimeout(100);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('foulee.v1')).settings);
  check(name, st.natationManuel === undefined, `annuler : ${JSON.stringify(st)}`);
  await page.close();
}
await browser.close();
server.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('pause-reprise : ok');
