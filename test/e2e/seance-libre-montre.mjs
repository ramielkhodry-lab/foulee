// Séance libre depuis la montre : le Raccourci envoie des mesures sans séance prévue,
// passkeys simulées par l'authentificateur virtuel de Chromium.
// l’Accueil propose de la noter, heure et durée de l’app Forme, cardio et kcal rattachés.
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../../public/', import.meta.url).pathname;
const workerDir = new URL('../../worker/', import.meta.url).pathname;
const APP_PORT = 8788;
const API_PORT = 8787;
const APP = `http://localhost:${APP_PORT}`;
const API = `http://localhost:${API_PORT}`;

// Base locale neuve à chaque exécution.
await rm(join(workerDir, '.wrangler/state'), { recursive: true, force: true });
// Workers AI n'existe qu'à distance : la copie de test de la configuration s'en passe
// (la route des conseils répond alors « IA indisponible »).
const toml = (await readFile(join(workerDir, 'wrangler.toml'), 'utf8')).replace(/\n# Workers AI[^\n]*\n\[ai\]\nbinding = "AI"\n?/, '\n');
await writeFile(join(workerDir, 'wrangler.test.toml'), toml);
execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'foulee', '--local', '--config', 'wrangler.test.toml'], { cwd: workerDir, stdio: 'ignore' });
const wrangler = spawn('npx', ['wrangler', 'dev', '--config', 'wrangler.test.toml', '--port', String(API_PORT), '--var', `APP_ORIGIN:${APP}`, '--var', 'RP_ID:localhost', '--var', 'APP_PATH:/'], { cwd: workerDir, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
// npx lance wrangler qui lance workerd : on arrête tout le groupe de processus.
const stopWrangler = () => { try { process.kill(-wrangler.pid, 'SIGTERM'); } catch {} };
process.on('exit', stopWrangler);
let wranglerLog = '';
wrangler.stdout.on('data', (d) => { wranglerLog += d; });
wrangler.stderr.on('data', (d) => { wranglerLog += d; });
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(`${API}/status`)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pathname === '/js/config.js') {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(`export const API_URL = '${API}';`);
  }
  const path = join(root, pathname.replace(/\/$/, '/index.html'));
  try {
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(await readFile(path));
  } catch { res.writeHead(404); res.end(); }
}).listen(APP_PORT);

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];

async function device(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  page.on('console', (m) => m.type() === 'error' && !/40[01]|503/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return { context, page };
}
const OUT = process.env.SHOTS || '/tmp';
const text = (page) => page.textContent('#app');
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('foulee.v1')));
// Le Raccourci : « date ISO 8601 avec fuseau;valeur », une ligne par mesure, en JSON {mesures}.
const iso = (t) => {
  const d = new Date(t);
  const off = -d.getTimezoneOffset();
  const p = (n, w = 2) => String(Math.abs(n)).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}${off >= 0 ? '+' : '-'}${p(Math.trunc(off / 60))}:${p(off % 60)}`;
};
const shortcut = (link, from, to, bpm) => {
  const lines = [];
  for (let t = from, i = 0; t <= to; t += 5000, i++) lines.push(`${iso(t)};${bpm(i)}`);
  return fetch(link, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesures: lines.join('\n') }) });
};
// Les autres mesures : « type;date;valeur;source », celles de l'iPhone en double.
const shortcutMontre = (link, from, to) => {
  const lines = [];
  for (let t = from; t <= to; t += 5000) {
    lines.push(`dist;${iso(t)};0,01;Apple Watch de Rami`, `dist;${iso(t)};0,012;iPhone de Rami`, `kcal;${iso(t)};0,5;Apple Watch de Rami`, `puiss;${iso(t)};121;Apple Watch de Rami`);
  }
  return fetch(link, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mesures: lines.join('\n') }) });
};

const seed = {
  profile: { prenom: '', questionnaire: { sports: ['course'], objectifCourse: '10km', joursCourse: [1, 5], answeredAt: 1 } },
  settings: { son: 'musique', annonces: 'signaux' },
  history: [],
};
const hm = (t) => new Date(t).toTimeString().slice(0, 5);
const checks = {};
try {
  const { context, page } = await device('rami');
  await page.goto(APP);
  await page.evaluate((s) => localStorage.setItem('foulee.v1', JSON.stringify(s)), seed);
  await page.goto(`${APP}/`);
  await page.click('[data-tab="profil"]');
  await page.click('[data-tab="compte"]');
  await page.waitForSelector('[data-register]');
  await page.fill('#acc-prenom', 'Rami');
  await page.click('[data-register]');
  await page.waitForSelector('[data-logout]', { timeout: 15000 });
  await page.click('[data-tab="profil"]');
  await page.waitForSelector('[data-cardiolink]');
  await page.click('[data-cardiolink]');
  await page.waitForSelector('#cardio-link');
  const link = await page.inputValue('#cardio-link');

  // Accueil sans envoi : rien.
  await page.click('[data-tab="accueil"]');
  checks['pas d’envoi : pas de carte'] = !(await page.$('.import-alert'));

  // Séance kettlebell non prévue : il y a 50 à 15 min, minute pile. Repos avant.
  const start = Math.floor((Date.now() - 50 * 60_000) / 60_000) * 60_000;
  const end = start + 35 * 60_000;
  await shortcut(link, start - 20 * 60_000, start - 5 * 60_000, () => 70);
  await shortcut(link, start, end, (i) => 128 + (i % 25));
  await shortcutMontre(link, start, end);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('.import-alert', { timeout: 8000 });
  const card = await page.textContent('.import-alert');
  checks['Accueil : carte « mesures envoyées, aucune séance »'] = card.includes('Ta montre a envoyé des mesures à') && card.includes('Noter une séance libre');
  await page.screenshot({ path: `${OUT}/iphone-1-accueil-carte.png` });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: `${OUT}/android-1-accueil-carte.png` });
  await page.setViewportSize({ width: 390, height: 844 });

  // « Pas une séance » : la carte disparaît, et ne revient pas au retour dans l'app.
  await page.click('[data-importvu]');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(1500);
  checks['« Pas une séance » : carte retirée'] = !(await page.$('.import-alert'));
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('foulee.v1')); delete d.settings.importVu; localStorage.setItem('foulee.v1', JSON.stringify(d)); });
  await page.goto(`${APP}/`);
  await page.waitForSelector('.import-alert', { timeout: 8000 });

  // Noter la séance libre : titre, heure et durée de l'app Forme.
  await page.click('[data-importlibre]');
  await page.waitForSelector('#activite');
  checks['formulaire « Séance libre »'] = (await page.textContent('h1')).includes('Séance libre') && Boolean(await page.$('#heure'));
  await page.fill('#activite', 'Kettlebell');
  await page.fill('#heure', hm(start));
  await page.waitForTimeout(300);
  await page.fill('#duree', '35');
  await page.locator('#duree').dispatchEvent('change');
  await page.waitForSelector('.hr-box', { timeout: 8000 });
  const f = await text(page);
  checks['mesures de la montre sur la plage'] = f.includes(`De ${hm(start)} à ${hm(end)}`) && /bpm de moyenne/.test(f) && /\d+kcal actives/.test(f);
  checks['pas de puissance ni de cadence pour une séance libre'] = !f.includes('W de puissance') && !f.includes('pas/min');
  await page.screenshot({ path: `${OUT}/iphone-2-saisie.png`, fullPage: true });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: `${OUT}/android-2-saisie.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-scale="difficulte"][data-v="3"]');
  await page.click('[data-savemanual]');
  await page.waitForSelector('text=Et maintenant');
  const h = (await stored(page)).history.find((x) => x.sport === 'autre');
  checks['enregistrée : titre, plage, cardio, kcal'] = h?.activite === 'Kettlebell' && h.fenetre?.[0] === start && h.fenetre[1] === end && h.cardio?.min >= 128 && h.cardio?.max <= 152 && h.montre?.kcal > 0 && h.elapsedSec === 2100;
  checks['distance montre pas prise comme chiffre de la séance'] = !h?.distanceKm;

  await page.click('[data-tab="accueil"]');
  await page.waitForTimeout(500);
  checks['Accueil : carte partie une fois la séance notée'] = !(await page.$('.import-alert'));
  await page.click('[data-tab="progression"]');
  await page.locator('details.hist').first().evaluate((el) => { el.open = true; });
  await page.waitForTimeout(300);
  const p = await text(page);
  checks['historique : Kettlebell, heure, ♥'] = p.includes(`Kettlebell · ${hm(start)}`) && p.includes('♥');
  await page.locator('details.hist[open]').first().screenshot({ path: `${OUT}/iphone-3-historique.png` });

  // Sans heure : séance libre notée comme avant, sans mesure.
  await page.click('[data-tab="accueil"]');
  await page.click('[data-manual="autre"]').catch(() => {});
  if (await page.$('#activite')) {
    await page.fill('#activite', 'Padel');
    await page.fill('#duree', '60');
    await page.click('[data-savemanual]');
    await page.waitForSelector('text=Et maintenant');
    const pad = (await stored(page)).history.find((x) => x.activite === 'Padel');
    checks['sans heure : notée sans mesure'] = pad && !pad.fenetre && !pad.cardio;
  }
} catch (e) {
  errors.push(`exception: ${e.message}`);
}

await browser.close();
server.close();
stopWrangler();
checks['aucune erreur'] = errors.length === 0;
console.log({ errors });
if (errors.length) console.log(wranglerLog.slice(-3000));
for (const [k, v] of Object.entries(checks)) console.log(v ? 'ok  ' : 'FAIL', k);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
