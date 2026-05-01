import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const baseUrl = 'http://localhost:5173';
const outDir = path.resolve('public', 'captures', 'auth-flow');

async function shot(page, name) {
  await page.screenshot({
    path: path.join(outDir, name),
    fullPage: false,
  });
}

async function run() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await shot(page, '01-auth-landing.png');

  await page.getByRole('button', { name: "S'inscrire" }).click();
  await page.waitForTimeout(500);
  await shot(page, '02-open-register.png');

  await page.getByLabel(/^Prénom$/).fill('Jean');
  await page.getByLabel(/^Nom$/).fill('Dupont');
  await shot(page, '03-fill-name.png');

  await page.getByLabel(/^Email/i).fill('jean.dupont@collegelacite.ca');
  await page.getByLabel(/^Programme$/).selectOption({ index: 1 });
  await shot(page, '04-fill-email-program.png');

  await page.getByLabel(/^Mot de passe$/).fill('Password123!');
  await page.getByLabel('Confirmer le mot de passe').fill('Password123!');
  await shot(page, '05-fill-passwords.png');

  await page.getByLabel(/J'accepte les/i).check();
  await shot(page, '06-ready-create-account.png');

  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForTimeout(500);
  await shot(page, '07-back-to-login.png');

  await page.getByLabel(/^Email/i).fill('jean.dupont@collegelacite.ca');
  await page.getByLabel(/^Mot de passe$/).fill('Password123!');
  await shot(page, '08-fill-login-form.png');

  await shot(page, '09-ready-login.png');

  await browser.close();
  console.log(`Captures generated in: ${outDir}`);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
