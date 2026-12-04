// Changer de palier soi-même (après 2 tests, ou dans Programme) et distance en courant.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';

const out = process.argv[2] || '/tmp/foulee-palier-tests';
await mkdir(out, { recursive: true });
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
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

// Progression : courbe, tests et cardio montrent tout l'historique. On arrive sur les 8
// dernières colonnes, on glisse pour remonter ; la bulle d'une vieille semaine marche toujours.
const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE'); };
const blocs = (secs) => secs.map((sec) => ({ sec, km: Math.round(sec * 2.6) / 1000, accM: 6 }));
const hr = (avg, course) => ({ avg, max: course + 14, min: 92, course, marche: avg - 12, n: 480, t0: 0, pas: 30, pts: Array.from({ length: 80 }, (_, i) => (i % 10 < 6 ? course : avg - 12)), source: 'montre' });
const history = [];
for (let w = 0; w < 20; w++) {
  history.push({ id: `r${w}`, sport: 'course', source: 'guidee', date: `${day(w * 7 + 1)}T18:00:00`, level: 2, sessionName: 'Palier 2', elapsedSec: 2400, distanceKm: 3 + (w % 5) * 0.4, difficulte: 3, cardio: hr(140 + (w % 4), 150 + (w % 6)) });
}
for (let k = 0; k < 11; k++) {
  history.push({ id: `t${k}`, sport: 'course', source: 'guidee', libre: true, level: null, sessionName: 'Test : 5 courses au max', date: `${day(k * 10 + 3)}T10:00:00`, elapsedSec: 1900, distanceKm: 3.1, blocsPrevus: 5, blocs: blocs([300 + k * 10, 280, 260, 240, 200]), enCourse: { km: 4.2, sec: 1500, accM: 6 }, difficulte: 4 });
}
const oldest = history.find((h) => h.id === 'r19');
const data = {
  profile: { prenom: 'Rami', questionnaire: { v: 1, answeredAt: 1, sports: ['course'], objectifCourse: '10km', joursCourse: [1, 5] } },
  sessions: [],
  history,
  settings: { son: 'musique', annonces: 'signaux' },
};

const browser = await chromium.launch();
const failures = [];
const check = (ok, msg) => { if (!ok) failures.push(msg); };
for (const [name, dev] of [['iphone', 'iPhone 13'], ['android', 'Pixel 7']]) {
  const context = await browser.newContext({ ...devices[dev] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((d) => { if (!localStorage.getItem('foulee.v1')) localStorage.setItem('foulee.v1', JSON.stringify(d)); }, data);
  await page.goto(base);
  await page.waitForSelector('#tabs');
  await page.click('#tabs [data-tab="progression"]');
  const sc = page.locator('.prog .curve-scroll');
  const st = await sc.evaluate((el) => ({ left: el.scrollLeft, max: el.scrollWidth - el.clientWidth, cols: el.querySelectorAll('.curve-x span').length }));
  check(st.cols >= 20, `${name} : ${st.cols} semaines au lieu de 20+`);
  check(st.max > 0 && Math.abs(st.left - st.max) < 2, `${name} : la courbe n'arrive pas sur la semaine en cours (${st.left}/${st.max})`);
  check(await page.locator('.prog .scroll-hint').count() === 1, `${name} : indication de glisser absente`);
  await sc.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${name}-1-courbe-recente.png` });

  // Toucher un point récent puis glisser : la bulle se ferme.
  const pts = sc.locator('[data-curvetip]');
  await pts.last().click();
  check(await page.locator('.prog .curve-float .curve-tip').count() === 1, `${name} : bulle récente absente`);
  await sc.evaluate((el) => { el.scrollLeft = 0; });
  await page.waitForTimeout(200);
  check(await page.locator('.prog .curve-float .curve-tip').count() === 0, `${name} : la bulle reste ouverte après le glisser`);

  // Tout à gauche : la plus vieille semaine, sa bulle entière à l'écran, et elle ouvre la séance.
  await pts.first().click();
  const tip = page.locator('.prog .curve-float .curve-tip');
  const txt = await tip.innerText();
  const dm = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
  check(/semaine du/i.test(txt), `${name} : bulle ancienne vide (${txt})`);
  const r = await tip.boundingBox();
  const vw = page.viewportSize().width;
  check(r && r.x >= 0 && r.x + r.width <= vw && r.y >= 0, `${name} : bulle coupée (${JSON.stringify(r)})`);
  await page.screenshot({ path: `${out}/${name}-2-courbe-ancienne-bulle.png` });
  await tip.click();
  await page.waitForTimeout(600);
  check(await page.locator(`details.hist[data-hist="${oldest.id}"]`).evaluate((el) => el.open), `${name} : la séance de ${dm(oldest.date)} ne s'ouvre pas`);

  // Tests et cardio : tout est là, on arrive sur les plus récents.
  await page.evaluate(() => scrollTo(0, 0));
  for (const [sel, n] of [['.tbars', 11], ['.hr-trend', 20]]) {
    const s = await page.locator(sel).evaluate((el) => ({ left: el.scrollLeft, max: el.scrollWidth - el.clientWidth, n: el.children.length }));
    check(s.n === n, `${name} : ${sel} ${s.n} colonnes au lieu de ${n}`);
    check(s.max > 0 && Math.abs(s.left - s.max) < 2, `${name} : ${sel} pas calé sur les plus récents (${s.left}/${s.max})`);
  }
  await page.locator('.tbars').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${name}-3-tests.png` });
  await page.locator('.tbars').evaluate((el) => { el.scrollLeft = 0; });
  await page.screenshot({ path: `${out}/${name}-4-tests-anciens.png` });
  await page.locator('.hr-trend').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${name}-5-cardio.png` });
  check(!errors.length, `${name} : erreurs ${errors.join(' | ')}`);
  await context.close();
}

// Peu de séances : rien ne défile, pas d'indication (comportement d'avant).
{
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  await page.addInitScript((d) => localStorage.setItem('foulee.v1', JSON.stringify(d)), { ...data, history: history.filter((h) => ['r0', 'r1', 't0'].includes(h.id)) });
  await page.goto(base);
  await page.click('#tabs [data-tab="progression"]');
  const s = await page.locator('.prog .curve-scroll').evaluate((el) => el.scrollWidth - el.clientWidth);
  check(s <= 1, `peu de séances : la courbe défile (${s})`);
  check(await page.locator('.scroll-hint').count() === 0, 'peu de séances : indication affichée');
  await page.screenshot({ path: `${out}/iphone-6-peu-de-seances.png`, fullPage: true });
  await context.close();
}

await browser.close();
server.close();
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log('courbes-glisser ok');
