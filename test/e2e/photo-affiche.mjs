// Photo de fin de séance → affiche : bouton dans le bilan, photo prise (simulée par un fichier),
// affiche avec les chiffres mesurés, partage, miniature dans l'historique (jamais dans
// foulee.v1, donc jamais synchronisée), orientation EXIF respectée.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';

const out = process.argv[2] || '/tmp/foulee-photo';
await mkdir(out, { recursive: true });
const root = new URL('../../public/', import.meta.url).pathname;
const fixtures = new URL('../fixtures/', import.meta.url).pathname;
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
  profile: { prenom: 'Rami', questionnaire: { v: 1, answeredAt: 1, sports: ['course', 'natation', 'muscu'], objectifCourse: '10km', joursCourse: [1, 5], joursNatation: [3], joursMuscu: [2, 6], bassin: 25, objectifNatation: 1000, lieu: 'corps', objectifMuscu: 'tonus', niveauMuscu: 'debutant' } },
  sessions: [],
  history: [
    { id: 'n1', sport: 'natation', source: 'saisie', date: '2026-12-02T12:30:00', sessionName: 'Natation', elapsedSec: 2280, swim: { longueurs: 44, bassinM: 25, nages: ['Crawl', 'Brasse'] } },
  ],
  settings: { son: 'musique', annonces: 'signaux' },
};
// Bilan laissé en attente (fin de course), comme après « Terminer ».
const bilan = { id: 'b1', sport: 'course', source: 'guidee', completedSteps: 7, steps: [], skipped: [], date: '2026-12-09T09:00:00', level: 5, sessionName: 'Palier 5 · 3 × 8 min', elapsedSec: 1930, distanceKm: 5.21, distanceSource: 'gps', allureSecKm: 370, deniveleM: 38, cardio: { avg: 152, max: 171, n: 380 }, difficulte: null, fatigue: null, douleur: 'mollet droit', commentaire: 'SECRET-RESSENTI' };

const browser = await chromium.launch();
const failures = [];
const imgB64 = (page, sel) => page.evaluate(async (s) => { const r = await fetch(document.querySelector(s).src); const b = new Uint8Array(await r.arrayBuffer()); let x = ''; for (const c of b) x += String.fromCharCode(c); return btoa(x); }, sel);

// Quelques pixels de la miniature gardée (IndexedDB), pour comparer deux photos.
const thumbPixels = (page) => page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 300));
  const t = await new Promise((res) => { const rq = indexedDB.open('foulee-photos'); rq.onsuccess = () => { const g = rq.result.transaction('thumbs').objectStore('thumbs').get('b1'); g.onsuccess = () => res(g.result); }; });
  const im = new Image(); im.src = t.url; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
  const out = [];
  for (const [fx, fy] of [[0.1, 0.1], [0.5, 0.2], [0.8, 0.5], [0.3, 0.6], [0.5, 0.9]]) out.push(...[...x.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data].slice(0, 3));
  return out;
});

for (const [name, dev] of [['iphone', 'iPhone 13'], ['android', 'Pixel 7']]) {
  const context = await browser.newContext({ ...devices[dev] });
  const page = await context.newPage();
  await page.clock.install({ time: new Date('2026-12-09T10:00:00') });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message + (process.env.DBG ? e.stack : '')));
  page.on('dialog', (d) => { if (!/Ne pas enregistrer/.test(d.message())) errors.push('dialog: ' + d.message()); d.accept(); });
  await page.addInitScript(([d, b]) => {
    if (!localStorage.getItem('foulee.v1')) { localStorage.setItem('foulee.v1', JSON.stringify(d)); localStorage.setItem('foulee.bilan', JSON.stringify(b)); }
    window.__shared = [];
    navigator.share = async (x) => { window.__shared.push({ text: x.text, files: (x.files || []).map((f) => ({ name: f.name, type: f.type, size: f.size })) }); };
    navigator.canShare = () => true;
  }, [data, bilan]);
  const check = (ok, msg) => { if (!ok) failures.push(`${name}: ${msg}`); };
  await page.goto(base);
  await page.click('[data-backbilan]');
  await page.waitForSelector('[data-photo="bilan"]', { state: 'attached' });
  await page.locator('label.photo-btn').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${name}-1-bilan-bouton.png` });
  check(/Prendre une photo pour l’affiche/.test(await page.textContent('#app')), 'bouton photo absent du bilan');
  check(await page.getAttribute('[data-photo="bilan"]', 'accept') === 'image/*', 'champ photo : accept');

  await page.setInputFiles('[data-photo="bilan"]', join(fixtures, 'photo-fin-seance.jpg'));
  await page.waitForSelector('.partage-sheet .partage-img img', { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('.partage-img img')?.complete);
  if (name === 'iphone') await writeFile(`${out}/affiche-course-photo.png`, Buffer.from(await imgB64(page, '.partage-img img'), 'base64'));
  await page.screenshot({ path: `${out}/${name}-2-affiche.png` });
  const sheet = await page.textContent('.partage-sheet');
  check(!/SECRET-RESSENTI|mollet/.test(sheet), 'ressenti visible');
  check(/Changer de photo/.test(sheet) && /Sans photo/.test(sheet), 'boutons photo de la feuille');
  check(/jamais synchronisée/.test(sheet), 'note photo');
  if (name === 'iphone') check(/Enregistrer l’image/.test(sheet), 'astuce Photos iPhone');
  const uprightPx = await thumbPixels(page);
  await page.click('[data-partageok]');
  await page.waitForFunction(() => window.__shared.length > 0);
  const sh = await page.evaluate(() => window.__shared.pop());
  check(sh.files.length === 1 && sh.files[0].type === 'image/png' && sh.files[0].size > 200000, `fichier : ${JSON.stringify(sh.files)}`);
  check(/5,21 km/.test(sh.text) && !/SECRET|mollet/.test(sh.text), `texte : ${sh.text}`);

  // Sans photo → affiche classique ; puis on remet la photo.
  await page.click('[data-photonone]');
  await page.waitForFunction(() => /Ajouter ma photo/.test(document.querySelector('.partage-photo')?.textContent || ''));
  await page.setInputFiles('.partage-sheet [data-photo]', join(fixtures, 'photo-fin-seance.jpg'));
  await page.waitForSelector('[data-photonone]');
  await page.click('[data-partageclose]');
  check(/Voir mon affiche/.test(await page.textContent('#app')), 'bilan : « Voir mon affiche »');

  // Enregistrer le bilan → « Et maintenant ? » garde l'affiche avec photo.
  await page.click('[data-savebilan]');
  await page.waitForSelector('[data-partage="b1"]');
  check(/Voir mon affiche/.test(await page.textContent('[data-partage="b1"]')), 'suite : « Voir mon affiche »');
  await page.locator('[data-partage="b1"]').dispatchEvent('click');
  await page.waitForSelector('[data-photonone]');
  await page.click('[data-partageclose]');

  // Miniature dans l'historique ; jamais dans foulee.v1 (synchro).
  await page.click('[data-tab="progression"]');
  await page.evaluate(() => { const d = document.querySelector('[data-hist="b1"]'); if (!d.open) d.querySelector('summary').click(); });
  await page.waitForSelector('[data-hist="b1"] .hist-photo');
  await page.evaluate(() => document.querySelector('[data-hist="b1"]').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}-3-historique-miniature.png` });
  check(!(await page.evaluate(() => /data:image/.test(localStorage.getItem('foulee.v1')))), 'photo dans foulee.v1');
  check(!(await page.evaluate(() => Object.keys(localStorage).some((k) => /data:image/.test(localStorage.getItem(k))))), 'photo dans localStorage');

  // Après relance : miniature gardée, photo entière oubliée.
  await page.reload();
  await page.click('[data-tab="progression"]');
  await page.evaluate(() => { const d = document.querySelector('[data-hist="b1"]'); if (!d.open) d.querySelector('summary').click(); });
  await page.waitForSelector('[data-hist="b1"] .hist-photo', { timeout: 5000 }).catch(() => check(false, 'miniature perdue après relance'));
  await page.locator('[data-partage="b1"]').dispatchEvent('click');
  await page.waitForSelector('.partage-photo label');
  check(/Reprendre une photo/.test(await page.textContent('.partage-photo')), 'après relance : « Reprendre une photo »');

  // Photo enregistrée couchée + EXIF 6 : l'affiche la remet droite (repère rouge en haut).
  await page.setInputFiles('.partage-sheet [data-photo]', join(fixtures, 'photo-exif-6.jpg'));
  await page.waitForSelector('[data-photonone]');
  await page.waitForFunction(() => document.querySelector('.partage-img img')?.complete);
  const exifPx = await thumbPixels(page);
  const diff = Math.max(...exifPx.map((v, n) => Math.abs(v - uprightPx[n])));
  check(diff < 40, `orientation EXIF ignorée (écart ${diff})`);
  check(!errors.length, errors.join(' | '));
  await context.close();
}
await browser.close();
server.close();
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(`ok photo-affiche : captures dans ${out}`);
