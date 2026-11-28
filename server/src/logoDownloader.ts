import fs from 'node:fs';
import path from 'node:path';

import type { Database } from 'better-sqlite3';

import { DATA_DIR } from './db/init.js';
import { mapInBatches } from './lib/batch.js';
import { logger } from './logger.js';
import { createBanksRepo } from './modules/banks/banks.repo.js';
import type { LogoSource } from './modules/banks/banks.types.js';

export const LOGOS_DIR = path.join(DATA_DIR, 'logos');

const LOGO_PATH = /^\/logos\/[^/\\]+$/;

/** Favicon du site (PNG) via Google, ou null si l'URL est invalide, absente ou injoignable. */
export async function fetchFavicon(loginUrl: string): Promise<Buffer | null> {
  let hostname: string;
  try {
    hostname = new URL(loginUrl).hostname;
  } catch {
    logger.warn(`logos: URL invalide : ${loginUrl}`);
    return null;
  }

  try {
    const res = await fetch(`https://www.google.com/s2/favicons?domain=${hostname}&sz=64`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      logger.warn(`logos: ${hostname} HTTP ${res.status}`);
      return null;
    }
    return Buffer.from(await res.arrayBuffer());
  } catch (err) {
    logger.warn(`logos: ${hostname} — ${(err as Error).message}`);
    return null;
  }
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

/** Écrit le logo sous un nouveau nom horodaté (cache navigateur), le référence puis retire l'ancien fichier. */
export function saveBankLogo(
  db: Database,
  bankId: number,
  buffer: Buffer,
  source: LogoSource,
): void {
  const banksRepo = createBanksRepo(db);
  const oldLogo = banksRepo.getById(bankId)?.logo ?? null;

  if (!fs.existsSync(LOGOS_DIR)) fs.mkdirSync(LOGOS_DIR, { recursive: true });
  let stamp = Date.now();
  while (fs.existsSync(path.join(LOGOS_DIR, `auto-${bankId}-${stamp}.png`))) stamp++;
  const filename = `auto-${bankId}-${stamp}.png`;
  fs.writeFileSync(path.join(LOGOS_DIR, filename), buffer);

  banksRepo.setLogo(bankId, `/logos/${filename}`, source);
  removeLogoFile(db, oldLogo);
}

/** Récupère le favicon de la banque et l'enregistre en 'auto' ; false si indisponible. */
export async function refreshAutoLogo(db: Database, bankId: number): Promise<boolean> {
  const bank = createBanksRepo(db).getById(bankId);
  if (!bank?.login_url) return false;
  const buffer = await fetchFavicon(bank.login_url);
  if (buffer === null) return false;
  saveBankLogo(db, bankId, buffer, 'auto');
  return true;
}

export async function downloadDefaultBankLogos(db: Database): Promise<void> {
  if (!fs.existsSync(LOGOS_DIR)) fs.mkdirSync(LOGOS_DIR, { recursive: true });

  await mapInBatches(createBanksRepo(db).getAll(), 5, async (bank) => {
    if (bank.logo || !bank.login_url) return;
    if (await refreshAutoLogo(db, bank.id)) logger.info(`logos: downloaded ${bank.name}`);
  });
}
