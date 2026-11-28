import fs from 'node:fs';
import path from 'node:path';

import type { Database } from 'better-sqlite3';

import { DATA_DIR } from './db/init.js';
import { mapInBatches } from './lib/batch.js';
import { toFileName } from './lib/stringUtils.js';
import { logger } from './logger.js';
import { createBanksRepo } from './modules/banks/banks.repo.js';
import type { Bank } from './modules/banks/banks.types.js';

export const LOGOS_DIR = path.join(DATA_DIR, 'logos');

const LOGO_PATH = /^\/logos\/[^/\\]+$/;

/** Hôte puis ses domaines parents (app.revolut.com → revolut.com), jusqu'à deux niveaux. */
export function faviconDomains(hostname: string): string[] {
  const labels = hostname.split('.');
  const domains: string[] = [];
  for (let i = 0; labels.length - i >= 2; i++) domains.push(labels.slice(i).join('.'));
  return domains.length > 0 ? domains : [hostname];
}

/** Favicon du site (PNG) via Google, ou null si l'URL est invalide, sans favicon ou injoignable. */
export async function fetchFavicon(loginUrl: string): Promise<Buffer | null> {
  let hostname: string;
  try {
    hostname = new URL(loginUrl).hostname;
  } catch {
    logger.warn(`logos: URL invalide : ${loginUrl}`);
    return null;
  }

  // Google répond 404 pour les sous-domaines de connexion sans favicon : on remonte au domaine parent
  for (const domain of faviconDomains(hostname)) {
    try {
      const res = await fetch(`https://www.google.com/s2/favicons?domain=${domain}&sz=64`, {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      logger.warn(`logos: ${domain} HTTP ${res.status}`);
    } catch (err) {
      logger.warn(`logos: ${domain} — ${(err as Error).message}`);
      return null;
    }
  }
  return null;
}

/** Supprime le fichier d'un ancien logo, s'il est dans /logos et que plus aucune banque ne l'utilise. */
export function removeLogoFile(db: Database, oldLogo: string | null): void {
  if (!oldLogo || !LOGO_PATH.test(oldLogo) || oldLogo.includes('..')) return;
  if (createBanksRepo(db).countByLogo(oldLogo) > 0) return;
  try {
    fs.unlinkSync(path.join(LOGOS_DIR, path.basename(oldLogo)));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn(`logos: suppression de ${oldLogo} — ${(err as Error).message}`);
    }
  }
}

/** Nom de fichier libre `<nom-de-banque>-<id>-<horodatage>.png` (horodaté pour le cache /logos). */
export function logoFileName(bankName: string, bankId: number): string {
  const base = `${toFileName(bankName) || 'bank'}-${bankId}`;
  let stamp = Date.now();
  while (fs.existsSync(path.join(LOGOS_DIR, `${base}-${stamp}.png`))) stamp++;
  return `${base}-${stamp}.png`;
}

/** Remplace le logo par un favicon « auto » sous un nom horodaté et supprime l'ancien fichier. */
export function replaceWithAutoLogo(db: Database, bankId: number, buffer: Buffer): void {
  const banksRepo = createBanksRepo(db);
  const bank = banksRepo.getById(bankId);
  if (!bank) return;
  const oldLogo = bank.logo;

  if (!fs.existsSync(LOGOS_DIR)) fs.mkdirSync(LOGOS_DIR, { recursive: true });
  const filename = logoFileName(bank.name, bankId);
  fs.writeFileSync(path.join(LOGOS_DIR, filename), buffer);

  banksRepo.setLogo(bankId, `/logos/${filename}`, 'auto');
  removeLogoFile(db, oldLogo);
}

/** Nom d'hôte d'une URL, ou null si absente ou invalide. */
export function hostOf(url: string | null): string | null {
  if (url === null) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Vrai si le fichier du logo actuel existe et contient exactement ces octets. */
export function isSameAsCurrentLogo(logo: string | null, buffer: Buffer): boolean {
  if (logo === null) return false;
  try {
    return fs.readFileSync(path.join(LOGOS_DIR, path.basename(logo))).equals(buffer);
  } catch {
    return false;
  }
}

/** Vrai si le logo est remplaçable (absent ou auto), l'URL non nulle et son hôte changé. */
export function shouldRefreshOnUrlChange(
  bank: Pick<Bank, 'logo_source' | 'login_url'>,
  newLoginUrl: string | null,
): boolean {
  const replaceable = bank.logo_source === null || bank.logo_source === 'auto';
  return replaceable && newLoginUrl !== null && hostOf(newLoginUrl) !== hostOf(bank.login_url);
}

/** Récupère le favicon de la banque et l'enregistre en 'auto' ; false si indisponible. */
export async function refreshAutoLogo(db: Database, bankId: number): Promise<boolean> {
  const bank = createBanksRepo(db).getById(bankId);
  if (!bank?.login_url) return false;
  const buffer = await fetchFavicon(bank.login_url);
  if (buffer === null) return false;
  replaceWithAutoLogo(db, bankId, buffer);
  return true;
}

export async function downloadDefaultBankLogos(db: Database): Promise<void> {
  if (!fs.existsSync(LOGOS_DIR)) fs.mkdirSync(LOGOS_DIR, { recursive: true });

  await mapInBatches(createBanksRepo(db).getAll(), 5, async (bank) => {
    if (!bank.login_url) return;
    if (bank.logo) {
      // Logo référencé mais fichier absent (ex. import) : retéléchargé sauf s'il a été envoyé à la main
      const missing = !fs.existsSync(path.join(LOGOS_DIR, path.basename(bank.logo)));
      if (!missing || bank.logo_source === 'upload') return;
    }
    if (await refreshAutoLogo(db, bank.id)) logger.info(`logos: downloaded ${bank.name}`);
  });
}
