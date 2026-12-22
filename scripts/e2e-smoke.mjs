// Smoke test e2e du parcours marchand (Playwright + Chromium système).
// Prérequis : `npm run build` (fait par `npm run test:e2e`) et la base D1 locale.
// Lance wrangler pages dev, crée une boutique de test via l'API admin,
// vérifie vitrine -> connexion -> ajout produit -> vitrine publique -> admin,
// puis supprime la boutique de test.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const { chromium } = require('playwright');
const PORT = 8788;
const BASE = `http://localhost:${PORT}`;
const STORE_NAME = 'E2E Boutique';
const STORE_SLUG = `e2e-boutique-${Date.now()}`;
const STORE_WHATSAPP = '237699000001';
const STORE_PIN = '4321';
const PRODUCT_NAME = `Produit E2E ${Date.now()}`;
const IMAGE_PATH = '/tmp/opencode/e2e-product.png';
const IMAGE_PATH_2 = '/tmp/opencode/e2e-product-2.png';
const IMAGE_2_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGOUsznBgA0wYRUdtBIA5qoBMm9vzTAAAAAASUVORK5CYII=';

function readDevVars() {
  const file = path.join(ROOT, '.dev.vars');
  const vars = {};
  if (!fs.existsSync(file)) return vars;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const [key, ...rest] = line.split('=');
    if (key && rest.length > 0) vars[key.trim()] = rest.join('=').trim();
  }
  return vars;
}

function createTestImage() {
  // PNG 2x2 suffit : la compression côté client l'agrandit à sa guise.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mNk+M9Qz8DAwMTAwMDAwAAAJ7QDfZyYHaQAAAAASUVORK5CYII=',
    'base64',
  );
  fs.mkdirSync(path.dirname(IMAGE_PATH), { recursive: true });
  fs.writeFileSync(IMAGE_PATH, png);
  fs.writeFileSync(IMAGE_PATH_2, Buffer.from(IMAGE_2_PNG, 'base64'));
}

async function waitForServer(timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/`);
      if (res.ok) return;
    } catch {
      // pas encore prêt
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('wrangler pages dev ne répond pas');
}

async function adminApi(method, urlPath, adminKey, body) {
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: { 'X-Admin-Key': adminKey, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status} ${data.error ?? ''}`);
  return data;
}

let server;
let storeId = null;
let browser;
let failed = false;

try {
  createTestImage();
  const devVars = readDevVars();
  const adminKey = devVars.ADMIN_KEY;
  if (!adminKey) throw new Error('ADMIN_KEY absent de .dev.vars');

  server = spawn('npx', ['wrangler', 'pages', 'dev', 'dist', '--port', String(PORT)], {
    cwd: ROOT,
    env: { ...process.env, NODE_OPTIONS: '--dns-result-order=ipv4first' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', () => undefined);
  server.stderr.on('data', () => undefined);
  await waitForServer();

  const created = await adminApi('POST', '/api/admin/licenses', adminKey, {
    storeName: STORE_NAME,
    slug: STORE_SLUG,
    whatsappNumber: STORE_WHATSAPP,
    city: 'Douala',
    plan: 'decouverte',
    pinCode: STORE_PIN,
    durationMonths: 1,
  });
  storeId = created.store?.id;
  if (!storeId) throw new Error('Boutique de test non créée');

  browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
  const page = await context.newPage();
  const step = async (label, fn) => {
    process.stdout.write(`- ${label}... `);
    await fn();
    console.log('ok');
  };

  await step('vitrine publique accessible', async () => {
    await page.goto(`${BASE}/boutique/${STORE_SLUG}`, { waitUntil: 'load' });
    await page.getByText(STORE_NAME, { exact: false }).first().waitFor({ timeout: 20000 });
  });

  await step('lien d’évitement accessible', async () => {
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
    if (focused !== 'Aller au contenu') throw new Error(`lien d’évitement non focusé (${focused})`);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const target = await page.evaluate(() => document.activeElement?.id);
    if (target !== 'main-content') throw new Error(`cible du lien incorrecte (${target})`);
  });

  await step('connexion marchand', async () => {
    await page.goto(`${BASE}/merchant`, { waitUntil: 'load' });
    await page.fill('input[autocomplete="username"]', STORE_NAME);
    await page.fill('input[autocomplete="current-password"]', STORE_PIN);
    await page.click('button[type="submit"]');
    await page.getByRole('button', { name: /Ajouter un article/i }).first().waitFor({ timeout: 20000 });
  });

  await step('ajout d’un produit', async () => {
    await page.getByRole('button', { name: /Ajouter un article/i }).first().click();
    await page.setInputFiles('input[type="file"]', [IMAGE_PATH, IMAGE_PATH_2]);
    await page.waitForFunction(() => {
      const input = document.querySelector('input[type="file"]');
      return !input || !input.disabled;
    }, undefined, { timeout: 20000 });
    await page.fill('input[placeholder*="Nike Dunk"]', PRODUCT_NAME);
    await page.fill('input[placeholder="Ex: 35000"]', '12000');
    await page.getByRole('button', { name: /Publier sur ma vitrine/i }).click();
    await page.getByText(PRODUCT_NAME).first().waitFor({ timeout: 20000 });
  });

  await step('produit visible sur la vitrine', async () => {
    await page.goto(`${BASE}/boutique/${STORE_SLUG}`, { waitUntil: 'load' });
    await page.getByText(PRODUCT_NAME).first().waitFor({ timeout: 20000 });
  });

  await step('galerie multi-photos sur la vitrine', async () => {
    await page.getByText(PRODUCT_NAME).first().click();
    await page.getByText('1/2').waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: 'Photo suivante' }).click();
    await page.getByText('2/2').waitFor({ timeout: 10000 });
  });

  await step('connexion admin', async () => {
    await page.goto(`${BASE}/karis-hq`, { waitUntil: 'load' });
    await page.fill('#admin-key', adminKey);
    await page.getByRole('button', { name: /Déverrouiller le registre/i }).click();
    await page.getByText(/Registre des boutiques/i).first().waitFor({ timeout: 20000 });
  });
  await step('piège de focus dans une modale', async () => {
    await page.fill('input[placeholder^="Nom, téléphone"]', STORE_NAME);
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: `Autres actions pour ${STORE_NAME}` }).click();
    await page.getByRole('menuitem', { name: /Générer un nouveau PIN/ }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.waitFor({ timeout: 10000 });
    const inside = await page.evaluate(() => {
      const dialogEl = document.querySelector('[role="alertdialog"]');
      return dialogEl ? dialogEl.contains(document.activeElement) : false;
    });
    if (!inside) throw new Error('le focus n’est pas piégé dans la modale');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    if (await page.getByRole('alertdialog').count()) throw new Error('Échap ne ferme pas la modale');
  });
} catch (error) {
  failed = true;
  console.error('\nECHEC :', error.message);
  if (browser) {
    const pages = browser.contexts().flatMap((context) => context.pages());
    if (pages[0]) {
      await pages[0].screenshot({ path: '/tmp/opencode/e2e-failure.png' }).catch(() => undefined);
      console.error('capture : /tmp/opencode/e2e-failure.png');
    }
  }
} finally {
  if (storeId) {
    try {
      const devVars = readDevVars();
      await adminApi('DELETE', `/api/admin/licenses?storeId=${encodeURIComponent(storeId)}`, devVars.ADMIN_KEY);
      console.log('- boutique de test supprimée');
    } catch {
      console.warn('- nettoyage de la boutique de test impossible');
    }
  }
  if (browser) await browser.close().catch(() => undefined);
  if (server) {
    server.kill('SIGTERM');
  }
  process.exit(failed ? 1 : 0);
}
