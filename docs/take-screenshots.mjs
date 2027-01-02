/**
 * Génère les captures d'écran pour le README, en thème clair ET sombre.
 *
 * Le thème par défaut de l'app suit la préférence système (`prefers-color-scheme`) :
 * on pilote donc le rendu via `page.emulateMedia({ colorScheme })`. Les captures
 * claires gardent leur nom d'origine (ex. `dashboard.png`) ; les versions sombres
 * reçoivent le suffixe `-dark` (ex. `dashboard-dark.png`).
 *
 * Prérequis : les deux serveurs doivent être lancés + base de test seedée.
 *   cd server && npm run db:seed:test
 *   cd server && npm run dev
 *   cd client && npm run dev
 *
 * Usage :
 *   node docs/take-screenshots.mjs
 *   SCREENSHOT_CHANNEL=msedge node docs/take-screenshots.mjs   (navigateur installé, sans `npx playwright install`)
 *   SCREENSHOT_THEME=dark node docs/take-screenshots.mjs       (un seul thème : light ou dark)
 *
 * Les captures sont enregistrées dans docs/screenshots/.
 */

import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.SCREENSHOT_BASE ?? 'http://localhost:5173';
const THEMES = process.env.SCREENSHOT_THEME ? [process.env.SCREENSHOT_THEME] : ['light', 'dark'];
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots');

const browser = await chromium.launch({ headless: true, channel: process.env.SCREENSHOT_CHANNEL });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' });
const page = await ctx.newPage();
page.setDefaultTimeout(10_000);

async function shot(name) {
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`  ${name}.png`);
}

// Passe par les cartes de /accounts : la sidebar masque les comptes non favoris.
async function shotAccount(accountName, name) {
  await page.goto(`${BASE}/accounts`);
  const card = page.locator('main').getByRole('link', { name: accountName }).first();
  await page.goto(`${BASE}${await card.getAttribute('href')}`);
  await shot(name);
}

// ── Auth ──────────────────────────────────────────────────────────────────────
console.log('Login...');
await page.goto(`${BASE}/login`);
await page.waitForSelector('#username');
await page.fill('#username', 'test');
await page.fill('#password', 'test');
await page.click('button[type="submit"]');
await page.waitForTimeout(3000);

// ── Capture de toutes les pages pour un thème donné ─────────────────────────────
async function captureAll(suffix) {
  await page.goto(`${BASE}/`);
  await shot(`dashboard${suffix}`);

  await page.goto(`${BASE}/transactions`);
  await shot(`transactions${suffix}`);

  await page.goto(`${BASE}/accounts`);
  await shot(`accounts${suffix}`);

  await shotAccount('Compte BNP', `account-detail${suffix}`);
  await shotAccount('PEA BoursoBank', `account-pea${suffix}`);
  await shotAccount('AV Linxea Spirit 2', `account-av${suffix}`);

  await page.goto(`${BASE}/reports`);
  await page.waitForTimeout(1000);
  // 2026 comparée à 2025 : la comparaison se coche dans un menu, refermé avant la capture
  await page.locator('main select').first().selectOption('2026');
  const compare = page.getByRole('button', { name: /^Comparer avec/ });
  await compare.click();
  await page.getByRole('checkbox', { name: '2025' }).check();
  await page.mouse.click(640, 5);
  await shot(`reports${suffix}`);

  // Synthèse courtier : réglages de démonstration posés dans le navigateur
  await page.evaluate(async () => {
    const get = async (url) => (await fetch(url)).json();
    const [me, summary] = await Promise.all([
      get('/api/auth/me'),
      get('/api/stats/broker-summary'),
    ]);
    const income = summary.income[0]?.subcategory_id;
    const rent = summary.expense.find((l) => l.subcategory === 'Loyer')?.subcategory_id;
    const user = me.user ?? me;
    localStorage.setItem(
      `cashctrl.brokerSummary.${user.id}`,
      JSON.stringify({
        name: 'Alex Martin',
        birthDate: '1990-01-15',
        familyStatus: 'single',
        children: '0',
        job: 'Chef de projet',
        contract: 'permanent',
        jobSince: '2019-03-01',
        firstTimeBuyer: true,
        projectType: 'main_home',
        careerSince: '2012',
        projectLocation: 'Lyon 3e',
        projectSurfaceMin: '50',
        projectSurface: '65',
        projectTimeline: 'Début 2027',
        projectPrice: '240000',
        projectNotaryFees: '18500',
        projectDownPayment: '40000',
        projectYears: '25',
        projectRate: '3.35',
        projectInsuranceRate: '0.25',
        incomeLines: income ? [income] : [],
        expenseLines: rent ? [rent] : [],
        endingLines: rent ? [rent] : [],
        payslipNet: '2800',
      }),
    );
  });
  await page.goto(`${BASE}/reports/summary`);
  await shot(`broker-summary${suffix}`);

  // Simulateur : deux durées pour le projet de la synthèse
  await page.evaluate(async () => {
    const me = await (await fetch('/api/auth/me')).json();
    const user = me.user ?? me;
    const base = { insuranceRate: '0.25', bankFees: '900', guaranteeFees: '2400' };
    localStorage.setItem(
      `cashctrl.loanSimulator.${user.id}`,
      JSON.stringify({
        amount: '',
        offers: [
          { ...base, name: 'Banque A', rate: '3.35', years: '25' },
          { ...base, name: 'Banque B', rate: '3.2', years: '20' },
        ],
      }),
    );
  });
  await page.goto(`${BASE}/reports/loan-simulator`);
  await shot(`loan-simulator${suffix}`);

  await page.goto(`${BASE}/scheduled`);
  await shot(`scheduled${suffix}`);

  await page.goto(`${BASE}/settings`);
  await shot(`settings${suffix}`);
}

// ── Thèmes : clair (noms d'origine), sombre (suffixe -dark) ─────────────────────
for (const colorScheme of THEMES) {
  console.log(`Captures (${colorScheme})...`);
  await page.emulateMedia({ colorScheme });
  await captureAll(colorScheme === 'dark' ? '-dark' : '');
}

await browser.close();
console.log('Terminé — captures dans docs/screenshots/');
