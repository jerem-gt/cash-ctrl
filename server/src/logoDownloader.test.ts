import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDb } from './db/init.js';
import { initSchema } from './db/schema.js';

// vi.mock hoisté leak entre fichiers avec isolate: false → vi.doMock + imports dynamiques
const fsMock = {
  existsSync: vi.fn(),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
  unlinkSync: vi.fn(),
};
let logger: (typeof import('./logger.js'))['logger'];
let mod: typeof import('./logoDownloader.js');

beforeAll(async () => {
  vi.doMock('node:fs', () => ({ default: fsMock }));
  vi.resetModules();
  ({ logger } = await import('./logger.js'));
  mod = await import('./logoDownloader.js');
});

afterAll(() => {
  vi.doUnmock('node:fs');
  vi.resetModules();
});

function setupDb() {
  const db = createDb(':memory:');
  initSchema(db);
  return db;
}

function insertBank(
  db: ReturnType<typeof setupDb>,
  name: string,
  logo: string | null,
  loginUrl: string | null,
) {
  return Number(
    db
      .prepare('INSERT INTO banks (name, logo, login_url) VALUES (?, ?, ?)')
      .run(name, logo, loginUrl).lastInsertRowid,
  );
}

function logoOf(db: ReturnType<typeof setupDb>, id: number) {
  return db.prepare('SELECT logo, logo_source FROM banks WHERE id = ?').get(id) as {
    logo: string | null;
    logo_source: string | null;
  };
}

const okResponse = { ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) };

beforeEach(() => {
  fsMock.existsSync.mockReturnValue(true);
  vi.spyOn(logger, 'warn').mockImplementation(() => {});
  vi.spyOn(logger, 'info').mockImplementation(() => {});
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('fetchFavicon', () => {
  it('retourne le PNG du favicon et passe un timeout', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse);
    vi.stubGlobal('fetch', fetchMock);
    const buffer = await mod.fetchFavicon('https://www.example.com/login');
    expect(buffer?.length).toBe(8);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://www.google.com/s2/favicons?domain=www.example.com&sz=64',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('retourne null sans appel réseau si l’URL est invalide', async () => {
    vi.stubGlobal('fetch', vi.fn());
    expect(await mod.fetchFavicon('pas-une-url')).toBeNull();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('retourne null sur une réponse HTTP en erreur', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    expect(await mod.fetchFavicon('https://www.example.com')).toBeNull();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('retourne null sur une erreur réseau', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));
    expect(await mod.fetchFavicon('https://www.example.com')).toBeNull();
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe('removeLogoFile', () => {
  it('supprime le fichier quand plus aucune banque ne le référence', () => {
    const db = setupDb();
    mod.removeLogoFile(db, '/logos/old.png');
    expect(fsMock.unlinkSync).toHaveBeenCalledOnce();
  });

  it('garde le fichier tant qu’une banque le référence', () => {
    const db = setupDb();
    insertBank(db, 'B', '/logos/shared.png', null);
    mod.removeLogoFile(db, '/logos/shared.png');
    expect(fsMock.unlinkSync).not.toHaveBeenCalled();
  });

  it.each([null, '/logos/../secret.png', '/etc/passwd', '/logos/a/b.png'])(
    'ignore le chemin %s',
    (logo) => {
      mod.removeLogoFile(setupDb(), logo);
      expect(fsMock.unlinkSync).not.toHaveBeenCalled();
    },
  );

  it('ignore ENOENT sans journaliser', () => {
    fsMock.unlinkSync.mockImplementation(() => {
      throw Object.assign(new Error('absent'), { code: 'ENOENT' });
    });
    mod.removeLogoFile(setupDb(), '/logos/gone.png');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('journalise les autres erreurs', () => {
    fsMock.unlinkSync.mockImplementation(() => {
      throw Object.assign(new Error('refusé'), { code: 'EPERM' });
    });
    mod.removeLogoFile(setupDb(), '/logos/locked.png');
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe('saveBankLogo', () => {
  it('écrit un nouveau fichier horodaté, met à jour la base et retire l’ancien', () => {
    const db = setupDb();
    const id = insertBank(db, 'B', '/logos/old.png', null);
    fsMock.existsSync.mockImplementation((p: string) => !p.includes('auto-'));
    mod.saveBankLogo(db, id, Buffer.from('png'), 'auto');
    const row = logoOf(db, id);
    expect(row.logo).toMatch(new RegExp(String.raw`^/logos/auto-${id}-\d+\.png$`));
    expect(row.logo_source).toBe('auto');
    expect(fsMock.writeFileSync).toHaveBeenCalledOnce();
    expect(fsMock.unlinkSync).toHaveBeenCalledOnce();
  });

  it('crée le dossier des logos s’il manque et évite un nom déjà pris', () => {
    const db = setupDb();
    const id = insertBank(db, 'B', null, null);
    fsMock.existsSync
      .mockReturnValueOnce(false) // dossier absent
      .mockReturnValueOnce(true) // nom horodaté déjà pris
      .mockReturnValue(false);
    mod.saveBankLogo(db, id, Buffer.from('png'), 'upload');
    expect(fsMock.mkdirSync).toHaveBeenCalledWith(expect.any(String), { recursive: true });
    expect(logoOf(db, id).logo_source).toBe('upload');
    expect(fsMock.unlinkSync).not.toHaveBeenCalled();
  });
});

describe('downloadDefaultBankLogos', () => {
  it('crée LOGOS_DIR quand il n’existe pas', async () => {
    fsMock.existsSync.mockReturnValueOnce(false);
    await mod.downloadDefaultBankLogos(setupDb());
    expect(fsMock.mkdirSync).toHaveBeenCalledWith(expect.any(String), { recursive: true });
  });

  it('ignore les banques qui ont déjà un logo', async () => {
    const db = setupDb();
    insertBank(db, 'BankWithLogo', '/logos/x.png', 'https://www.example.com/login');
    vi.stubGlobal('fetch', vi.fn());
    await mod.downloadDefaultBankLogos(db);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it('ignore les banques sans login_url', async () => {
    const db = setupDb();
    insertBank(db, 'BankNoUrl', null, null);
    vi.stubGlobal('fetch', vi.fn());
    await mod.downloadDefaultBankLogos(db);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it('télécharge et enregistre le logo en « auto »', async () => {
    const db = setupDb();
    const id = insertBank(db, 'BankToFetch', null, 'https://www.example.com/login');
    fsMock.existsSync.mockReturnValueOnce(true).mockReturnValue(false);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse));
    await mod.downloadDefaultBankLogos(db);
    expect(vi.mocked(fetch)).toHaveBeenCalledOnce();
    expect(fsMock.writeFileSync).toHaveBeenCalled();
    expect(logoOf(db, id).logo_source).toBe('auto');
  });

  it('journalise et laisse la banque sans logo quand le téléchargement échoue', async () => {
    const db = setupDb();
    const id = insertBank(db, 'BankHttpErr', null, 'https://www.example.com/login');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await mod.downloadDefaultBankLogos(db);
    expect(logger.warn).toHaveBeenCalled();
    expect(logoOf(db, id).logo).toBeNull();
  });
});

describe('refreshAutoLogo', () => {
  it('retourne false sans login_url', async () => {
    const db = setupDb();
    const id = insertBank(db, 'NoUrl', null, null);
    expect(await mod.refreshAutoLogo(db, id)).toBe(false);
  });
});
