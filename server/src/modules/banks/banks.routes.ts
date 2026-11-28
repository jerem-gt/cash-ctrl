import type { Database } from 'better-sqlite3';
import { type RequestHandler, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';

import { BadRequestError, ConflictError, HttpError, NotFoundError } from '../../lib/errors.js';
import { assertFound, parseIdParam } from '../../lib/routeHelpers.js';
import { nameSchema } from '../../lib/validators.js';
import {
  fetchFavicon,
  isSameAsCurrentLogo,
  logoFileName,
  LOGOS_DIR,
  refreshAutoLogo,
  removeLogoFile,
  replaceWithAutoLogo,
  shouldRefreshOnUrlChange,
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

export function createBanksRouter(db: Database): Router {
  const banksRepo = createBanksRepo(db);
  const accountsRepo = createAccountsRepo(db);
  const router = Router();
  router.use(requireAuth);

  // Banque déjà vérifiée par checkBank : son nom donne le nom du fichier.
  const upload = multer({
    storage: multer.diskStorage({
      destination: LOGOS_DIR,
      filename: (req, _file, cb) => {
        const id = parseIdParam(req);
        cb(null, logoFileName(banksRepo.getById(id)?.name ?? '', id));
      },
    }),
    limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith('image/')),
  });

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
    if (shouldRefreshOnUrlChange(bank, login_url)) {
      await refreshAutoLogo(db, id);
    }
    res.json(banksRepo.getById(id));
  });

  // Banque avec adresse de connexion, ou erreur 404 / 400.
  const bankWithLoginUrl = (id: number) => {
    assertFound(banksRepo, id, 'bank.not_found');
    const bank = banksRepo.getById(id);
    if (!bank?.login_url) {
      throw new BadRequestError('bank.no_login_url');
    }
    return { bank, loginUrl: bank.login_url };
  };

  const fetchFaviconOrThrow = async (loginUrl: string): Promise<Buffer> => {
    const buffer = await fetchFavicon(loginUrl);
    if (buffer === null) {
      throw new HttpError(502, 'bank.logo_fetch_failed');
    }
    return buffer;
  };

  router.get('/:id/logo/remote', async (req, res) => {
    const { bank, loginUrl } = bankWithLoginUrl(parseIdParam(req));
    const buffer = await fetchFaviconOrThrow(loginUrl);
    res.json({
      logo: `data:image/png;base64,${buffer.toString('base64')}`,
      same: isSameAsCurrentLogo(bank.logo, buffer),
    });
  });

  router.post('/:id/logo/remote', async (req, res) => {
    const id = parseIdParam(req);
    const { loginUrl } = bankWithLoginUrl(id);
    const buffer = await fetchFaviconOrThrow(loginUrl);
    replaceWithAutoLogo(db, id, buffer);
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
