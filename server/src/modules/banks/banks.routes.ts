import fs from 'node:fs';
import path from 'node:path';

import type { Database } from 'better-sqlite3';
import { type RequestHandler, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';

import { BadRequestError, ConflictError, HttpError, NotFoundError } from '../../lib/errors.js';
import { assertFound, parseIdParam } from '../../lib/routeHelpers.js';
import { nameSchema } from '../../lib/validators.js';
import {
  fetchFavicon,
  LOGOS_DIR,
  refreshAutoLogo,
  removeLogoFile,
  saveBankLogo,
} from '../../logoDownloader.js';
import { requireAuth } from '../../middleware.js';
import { createAccountsRepo } from '../accounts/accounts.repo.js';
import { createBanksRepo } from './banks.repo.js';

export const bankSchema = z.object({
  name: nameSchema,
  login_url: z.url().nullable().optional(),
});

export const reorderSchema = z.array(
  z.object({ id: z.number().int(), sort_order: z.number().int() }),
);

const upload = multer({
  storage: multer.diskStorage({
    destination: LOGOS_DIR,
    filename: (req, _file, cb) => cb(null, `bank-${String(req.params.id)}-${Date.now()}.png`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith('image/')),
});

function hostOf(url: string | null): string | null {
  if (url === null) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Octets du fichier de logo actuel, ou null s'il n'y en a pas / est absent. */
function currentLogoBytes(logo: string | null): Buffer | null {
  if (logo === null) return null;
  try {
    return fs.readFileSync(path.join(LOGOS_DIR, path.basename(logo)));
  } catch {
    return null;
  }
}

export function createBanksRouter(db: Database): Router {
  const banksRepo = createBanksRepo(db);
  const accountsRepo = createAccountsRepo(db);
  const router = Router();
  router.use(requireAuth);

  router.get('/', (_req, res) => {
    res.json(banksRepo.getAll());
  });

  router.put('/reorder', (req, res) => {
    const data = reorderSchema.parse(req.body);
    banksRepo.reorder(data);
    res.status(204).end();
  });

  router.post('/', async (req, res) => {
    const data = bankSchema.parse(req.body);
    const login_url = data.login_url?.trim() || null;
    const id = Number(banksRepo.create(data.name.trim(), login_url).lastInsertRowid);
    if (login_url) await refreshAutoLogo(db, id);
    res.status(201).json(banksRepo.getById(id));
  });

  router.put('/:id', async (req, res) => {
    const id = parseIdParam(req);
    const bank = banksRepo.getById(id);
    if (!bank) {
      throw new NotFoundError('bank.not_found');
    }
    const data = bankSchema.parse(req.body);
    const login_url =
      data.login_url === undefined ? bank.login_url : data.login_url?.trim() || null;
    banksRepo.update(id, data.name.trim(), login_url);
    const replaceable = bank.logo_source === null || bank.logo_source === 'auto';
    if (login_url && replaceable && hostOf(login_url) !== hostOf(bank.login_url)) {
      await refreshAutoLogo(db, id);
    }
    res.json(banksRepo.getById(id));
  });

  // Banque avec adresse de connexion, ou erreur 404 / 400.
  const bankWithLoginUrl = (id: number) => {
    const bank = banksRepo.getById(id);
    if (!bank) {
      throw new NotFoundError('bank.not_found');
    }
    if (!bank.login_url) {
      throw new BadRequestError('bank.no_login_url');
    }
    return { bank, loginUrl: bank.login_url };
  };

  router.get('/:id/logo/remote', async (req, res) => {
    const { bank, loginUrl } = bankWithLoginUrl(parseIdParam(req));
    const buffer = await fetchFavicon(loginUrl);
    if (buffer === null) {
      throw new HttpError(502, 'bank.logo_fetch_failed');
    }
    res.json({
      logo: `data:image/png;base64,${buffer.toString('base64')}`,
      same: currentLogoBytes(bank.logo)?.equals(buffer) ?? false,
    });
  });

  router.post('/:id/logo/remote', async (req, res) => {
    const id = parseIdParam(req);
    const { loginUrl } = bankWithLoginUrl(id);
    const buffer = await fetchFavicon(loginUrl);
    if (buffer === null) {
      throw new HttpError(502, 'bank.logo_fetch_failed');
    }
    saveBankLogo(db, id, buffer, 'auto');
    res.json(banksRepo.getById(id));
  });

  // Banque vérifiée avant multer, qui écrit le fichier dès sa réception.
  const checkBank: RequestHandler = (req, _res, next) => {
    assertFound(banksRepo, parseIdParam(req), 'bank.not_found');
    next();
  };

  router.post('/:id/logo', checkBank, upload.single('logo'), (req, res) => {
    const id = parseIdParam(req);
    const bank = banksRepo.getById(id);
    if (!bank) {
      throw new NotFoundError('bank.not_found');
    }
    if (!req.file) {
      throw new BadRequestError('bank.no_file');
    }
    banksRepo.setLogo(id, `/logos/${req.file.filename}`, 'upload');
    removeLogoFile(db, bank.logo);
    res.json(banksRepo.getById(id));
  });

  router.delete('/:id', (req, res) => {
    const id = parseIdParam(req);
    assertFound(banksRepo, id, 'bank.not_found');
    const cnt = accountsRepo.countByBankId(id);
    if (cnt > 0) {
      throw new ConflictError('bank.in_use', { count: cnt });
    }
    banksRepo.delete(id);
    res.status(204).end();
  });

  return router;
}
