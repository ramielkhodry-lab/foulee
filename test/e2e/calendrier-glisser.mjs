// Calendrier du Programme : glisser une séance (appui long au doigt), échange de deux séances,
// toucher puis toucher le jour, filtres par sport, vue mois.
// Rami : course lun/ven, natation mer, muscu mar/sam. Mercredi 2/12.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const out = process.argv[2] || '/tmp';
const root = new URL('../../public/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  try {
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(await readFile(path));
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

const data = {
  profile: { prenom: 'Rami', questionnaire: { v: 1, answeredAt: 1, sports: ['course', 'natation', 'muscu'], objectifCourse: '10km', joursCourse: [1, 5], joursNatation: [3], joursMuscu: [2, 6], lieu: 'halteres', objectifMuscu: 'tonus', niveauMuscu: 'debutant' } },
  sessions: [],
  history: [
    { id: 'r1', sport: 'course', date: '2026-11-30T08:00', level: 4, elapsedSec: 2400, difficulte: 3 },
    { id: 'm1', sport: 'muscu', date: '2026-12-01T18:00', exercices: [] },
  ],
  settings: { son: 'musique', annonces: 'signaux' },
};

const errors = [];
const browser = await chromium.launch();
for (const [name, dev] of [['iphone', devices['iPhone 13']], ['android', devices['Pixel 7']]]) {
  const ctx = await browser.newContext({ ...dev });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.clock.setFixedTime(new Date('2026-12-02T09:00:00'));
  page.on('pageerror', (e) => errors.push(`${name} ${e.message}`));
  await page.addInitScript((d) => { if (!localStorage.getItem('foulee.v1')) localStorage.setItem('foulee.v1', JSON.stringify(d)); }, data);
  await page.goto(base);
  await page.click('[data-tab="programme"]');
  await page.waitForSelector('#cal');
  await page.locator('#cal').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -40));
  await page.screenshot({ path: `${out}/${name}-1-semaine.png` });
  const at = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  // Appui long sur la muscu du samedi, glissée sur la course du vendredi.
  const a = await at('[data-calitem="2026-12-05|muscu"]');
  const b = await at('[data-calday="2026-12-04"]');
  await touch('touchStart', a);
  await page.waitForTimeout(500);
  await touch('touchMove', { x: (a.x + b.x) / 2, y: a.y });
  await touch('touchMove', b);
  await page.waitForTimeout(100);
  if (!(await page.locator('.cal-ghost').count())) errors.push(`${name} pas de séance qui suit le doigt`);
  if (!(await page.locator('[data-calday="2026-12-04"].drop.swap').count())) errors.push(`${name} jour visé pas signalé`);
  await page.screenshot({ path: `${out}/${name}-2-glisser.png` });
  await touch('touchEnd');
  await page.waitForTimeout(600); // le clic qui suit un glisser est ignoré 0,5 s
  await page.waitForSelector('.cal-ask');
  await page.screenshot({ path: `${out}/${name}-3a-choix.png` });
  await page.click('[data-calmode="echange"]');
  await page.screenshot({ path: `${out}/${name}-3-echangees.png` });
  if (!(await page.locator('[data-calday="2026-12-04"] [data-calitem="2026-12-04|muscu"]').count())) errors.push(`${name} muscu pas le vendredi`);
  if (!(await page.locator('[data-calday="2026-12-05"] [data-calitem="2026-12-05|course"]').count())) errors.push(`${name} course pas le samedi`);
  const msg = await page.textContent('.cal-msg');
  if (!/Muscu le vendredi 4, course le samedi 5/.test(msg)) errors.push(`${name} message : ${msg}`);
  const dec = await page.evaluate(() => JSON.parse(localStorage.getItem('foulee.v1')).settings.decalages);
  if (dec?.length !== 2) errors.push(`${name} décalages : ${JSON.stringify(dec)}`);
  // La liste du programme suit.
  const list = await page.locator('.timeline .plan-row summary b').allTextContents();
  if (!list.some((t) => /ven\. 4 déc\..*Séance/i.test(t) || /ven\. 4/.test(t))) errors.push(`${name} liste : ${list.slice(0, 4)}`);
  // Annuler.
  await page.click('[data-calundo]');
  if (!(await page.locator('[data-calitem="2026-12-04|course"]').count())) errors.push(`${name} annuler`);
  // Deux séances le même jour : muscu du samedi ajoutée au vendredi.
  await page.click('[data-calitem="2026-12-05|muscu"]');
  await page.click('[data-calday="2026-12-04"]');
  await page.click('[data-calmode="ajout"]');
  if ((await page.locator('[data-calday="2026-12-04"] [data-calitem]').count()) !== 2) errors.push(`${name} deux séances le vendredi`);
  await page.screenshot({ path: `${out}/${name}-3b-deux-le-meme-jour.png` });
  await page.click('[data-tab="accueil"]');
  await page.click('[data-pickday="2026-12-04"]');
  if ((await page.locator('.day-card').count()) !== 2) errors.push(`${name} accueil : pas les deux séances`);
  await page.locator('.day-card').nth(1).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${name}-3c-accueil-deux-seances.png` });
  await page.click('[data-tab="programme"]');
  await page.click('[data-calundo]');
  // Toucher puis toucher le jour : course du vendredi au jeudi (jour libre).
  await page.click('[data-calitem="2026-12-04|course"]');
  await page.screenshot({ path: `${out}/${name}-4-toucher.png` });
  await page.click('[data-calday="2026-12-03"]');
  if (!(await page.locator('[data-calitem="2026-12-03|course"].moved').count())) errors.push(`${name} toucher-toucher`);
  // Refusé : course du jeudi au dimanche, collée à celle du lundi.
  await page.click('[data-calitem="2026-12-03|course"]');
  await page.click('[data-calday="2026-12-06"]');
  const err = await page.textContent('.cal-msg');
  if (!/jour de repos/.test(err)) errors.push(`${name} refus : ${err}`);
  await page.screenshot({ path: `${out}/${name}-5-refus.png` });
  // Filtre : sans la natation.
  await page.click('[data-calsport="natation"]');
  if (await page.locator('#cal [data-calitem$="|natation"]').count()) errors.push(`${name} filtre natation`);
  // Vue mois.
  await page.click('[data-calview="mois"]');
  await page.locator('#cal').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -40));
  await page.screenshot({ path: `${out}/${name}-6-mois-sans-natation.png` });
  if (!/décembre 2026/.test(await page.textContent('.cal-nav b'))) errors.push(`${name} mois`);
  await page.click('[data-calsport="natation"]');
  // Accueil : le calendrier de l'accueil est toujours là et suit le déplacement.
  await page.click('[data-tab="accueil"]');
  if (!(await page.locator('#week').count())) errors.push(`${name} calendrier de l'accueil disparu`);
  // Bouton « Calendrier » sur la semaine de l'Accueil : le calendrier en grand.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${out}/${name}-7-accueil-bouton.png` });
  await page.click('[data-opencal]');
  await page.waitForSelector('#cal');
  if (!(await page.locator('#cal [data-calitem]').count())) errors.push(`${name} calendrier vide`);
  await page.screenshot({ path: `${out}/${name}-8-calendrier-plein-ecran.png` });
  await page.click('[data-tab="accueil"]');
  if (!(await page.locator('#week').count())) errors.push(`${name} retour accueil`);
  await ctx.close();
}
await browser.close();
server.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('calendrier glisser : ok');
