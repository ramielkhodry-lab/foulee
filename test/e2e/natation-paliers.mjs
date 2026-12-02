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



// Paliers de natation : Rami nage 41 longueurs le 2 décembre pour un objectif de 32 (palier 8).
// La séance suivante reste au palier 8 (32 longueurs), puis un palier toutes les 2 séances.
// Captures iPhone et Android : node test/e2e/natation-paliers.mjs <dossier>
const data = {
  owner: 'rami',
  profile: { prenom: 'Rami', questionnaire: { v: 1, answeredAt: 1, sports: ['course', 'natation', 'muscu'], joursCourse: [1, 5], joursNatation: [3], joursMuscu: [2, 6], bassin: 25, objectifNatation: 1500, lieu: 'halteres', objectifMuscu: 'muscle', niveauMuscu: 'reprise', objectifCourse: '10km', niveauCourse: 4, niveauNatation: 24 } },
  sessions: [], settings: { son: 'musique', annonces: 'signaux', materiel: ['elastique'] },
  history: [
    { id: 'n1', sport: 'natation', date: '2026-11-25T19:00:00', swim: { longueurs: 30, bassinM: 25 }, difficulte: 3, durationSec: 2700 },
    { id: 'r1', sport: 'course', date: '2026-11-30T09:00:00', level: 4, difficulte: 3, durationSec: 2100 },
    { id: 'n2', sport: 'natation', date: '2026-12-02T19:00:00', swim: { longueurs: 41, bassinM: 25 }, difficulte: 3, durationSec: 2760 },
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
  await page.clock.install({ time: new Date('2026-12-09T08:00:00') });
  page.on('pageerror', (e) => errors.push(`${name} : ${e.message}`));
  await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const API_URL = '';" }));
  await page.addInitScript((d) => { if (!localStorage.getItem('foulee.v1')) localStorage.setItem('foulee.v1', JSON.stringify(d)); }, data);
  await page.goto(base);
  // 1. Accueil le mercredi 9 : palier 8, 32 longueurs (pas 41).
  const card = page.locator('.day-card.natation');
  await card.waitFor();
  const t1 = await card.textContent();
  check(name, /Palier 8\/15 · 32 longueurs[\s\S]*800 m en bassin/.test(t1), `carte : ${t1.slice(0, 200)}`);
  check(name, /un bon jour ne fait pas sauter de palier/.test(t1), 'raison absente');
  await page.evaluate(() => document.querySelector('.day-card.natation .why-tips').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${out}/${name}-1-accueil-palier-8.png` });
  // 2. Programme : palier affiché sur chaque natation, 32 puis 36, 36, 40.
  await page.click('#tabs [data-tab="programme"]');
  await page.waitForTimeout(200);
  const rows = await page.locator('.li').filter({ hasText: 'longueurs' }).allTextContents();
  check(name, /palier 8\/15/.test(await page.locator('main').textContent()), 'palier absent du Programme');
  const seq = rows.map((r) => (/longueurs · (\d+) m/.exec(r) || [])[1]).filter(Boolean).slice(0, 4).join(',');
  check(name, seq.startsWith('900'), `suite : ${seq}`); // 14 jours affichés : 32 aujourd'hui, 36 mercredi prochain
  await page.locator('.li').filter({ hasText: 'longueurs' }).first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 120));
  await page.screenshot({ path: `${out}/${name}-2-programme-paliers.png` });
  await page.close();
}
await browser.close();
server.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('OK');
