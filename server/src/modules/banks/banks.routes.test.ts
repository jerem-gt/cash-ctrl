import fs from 'node:fs';
import path from 'node:path';

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from '../../logger.js';
import { LOGOS_DIR } from '../../logoDownloader.js';
import { createTestContext, type TestContext } from '../../tests/helpers/testApp.js';

describe('/api/banks', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  it('GET / retourne un tableau de banques', async () => {
    const res = await ctx.agent.get('/api/banks');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST / crée une banque', async () => {
    const res = await ctx.agent.post('/api/banks').send({ name: 'TestBank' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('TestBank');
    expect(res.body.logo).toBeNull();
  });

  it('POST / retourne 400 si le nom est manquant', async () => {
    const res = await ctx.agent.post('/api/banks').send({});
    expect(res.status).toBe(400);
  });

  it('PUT /:id met à jour le nom de la banque', async () => {
    const create = await ctx.agent.post('/api/banks').send({ name: 'OldBank' });
    const id = create.body.id;
    const res = await ctx.agent.put(`/api/banks/${id}`).send({ name: 'NewBank' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('NewBank');
  });

  it('PUT /:id retourne 404 pour une banque inconnue', async () => {
    const res = await ctx.agent.put('/api/banks/99999').send({ name: 'x' });
    expect(res.status).toBe(404);
  });

  it("POST /:id/logo retourne 400 si aucun fichier n'est envoyé", async () => {
    const create = await ctx.agent.post('/api/banks').send({ name: 'LogoBank' });
    const id = create.body.id;
    const res = await ctx.agent.post(`/api/banks/${id}/logo`);
    expect(res.status).toBe(400);
  });

  it.each([
    ['abc', 400, 'common.invalid_param'],
    ['99999', 404, 'bank.not_found'],
  ])('POST /:id/logo refuse la banque « %s » sans écrire le fichier', async (id, status, code) => {
    const before = fs.existsSync(LOGOS_DIR) ? fs.readdirSync(LOGOS_DIR).length : 0;
    const res = await ctx.agent
      .post(`/api/banks/${id}/logo`)
      .attach('logo', Buffer.from('png'), { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    const after = fs.existsSync(LOGOS_DIR) ? fs.readdirSync(LOGOS_DIR).length : 0;
    expect(after).toBe(before);
  });

  it('DELETE /:id supprime une banque', async () => {
    const create = await ctx.agent.post('/api/banks').send({ name: 'ToDeleteBank' });
    const res = await ctx.agent.delete(`/api/banks/${create.body.id}`);
    expect(res.status).toBe(204);
  });

  it('DELETE /:id retourne 404 pour une banque inconnue', async () => {
    expect((await ctx.agent.delete('/api/banks/99999')).status).toBe(404);
  });

  describe('PUT /reorder', () => {
    it("réordonne les banques et persiste l'ordre", async () => {
      const b1 = (await ctx.agent.post('/api/banks').send({ name: 'Banque A' })).body;
      const b2 = (await ctx.agent.post('/api/banks').send({ name: 'Banque B' })).body;

      const res = await ctx.agent.put('/api/banks/reorder').send([
        { id: b2.id, sort_order: 0 },
        { id: b1.id, sort_order: 1 },
      ]);
      expect(res.status).toBe(204);

      const list = (await ctx.agent.get('/api/banks')).body as { id: number }[];
      const ids = list.map((b) => b.id);
      expect(ids.indexOf(b2.id)).toBeLessThan(ids.indexOf(b1.id));
    });

    it("retourne 400 si le body n'est pas un tableau valide", async () => {
      const res = await ctx.agent.put('/api/banks/reorder').send({ id: 1 });
      expect(res.status).toBe(400);
    });

    it('retourne 400 si un élément est malformé', async () => {
      const res = await ctx.agent.put('/api/banks/reorder').send([{ id: 'abc', sort_order: 0 }]);
      expect(res.status).toBe(400);
    });
  });

  describe('logos', () => {
    const PNG_A = Buffer.from('png-a');
    const PNG_B = Buffer.from('png-b');
    let counter = 0;

    const stubFavicon = (bytes: Buffer | null) =>
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            bytes === null
              ? { ok: false, status: 404 }
              : { ok: true, arrayBuffer: () => Promise.resolve(new Uint8Array(bytes).buffer) },
          ),
      );
    const fileOf = (logo: string) => path.join(LOGOS_DIR, path.basename(logo));
    const newBank = async (login_url?: string) => {
      const res = await ctx.agent.post('/api/banks').send({ name: `LogoB${++counter}`, login_url });
      return res.body as { id: number; name: string; logo: string; logo_source: string | null };
    };

    beforeEach(() => {
      vi.spyOn(logger, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('POST / avec une URL récupère le logo (source auto)', async () => {
      stubFavicon(PNG_A);
      const bank = await newBank('https://a.example.com/login');
      expect(bank.logo).toMatch(
        new RegExp(String.raw`^/logos/${bank.name.toLowerCase()}-${bank.id}-\d+\.png$`),
      );
      expect(bank.logo_source).toBe('auto');
      expect(fs.readFileSync(fileOf(bank.logo))).toEqual(PNG_A);
    });

    it('POST / avec une URL reste en 201 sans logo si la récupération échoue', async () => {
      stubFavicon(null);
      const bank = await newBank('https://a.example.com/login');
      expect(bank.id).toBeGreaterThan(0);
      expect(bank.logo).toBeNull();
      expect(bank.logo_source).toBeNull();
    });

    it('PUT / remplace le logo auto quand le domaine change et supprime l’ancien fichier', async () => {
      stubFavicon(PNG_A);
      const bank = await newBank('https://a.example.com/login');
      stubFavicon(PNG_B);
      const res = await ctx.agent
        .put(`/api/banks/${bank.id}`)
        .send({ name: bank.name, login_url: 'https://b.example.org' });
      expect(res.status).toBe(200);
      expect(res.body.logo).not.toBe(bank.logo);
      expect(res.body.logo_source).toBe('auto');
      expect(fs.existsSync(fileOf(bank.logo))).toBe(false);
      expect(fs.readFileSync(fileOf(res.body.logo))).toEqual(PNG_B);
    });

    it('PUT / ne refait rien si le domaine est inchangé ou si l’URL devient nulle', async () => {
      stubFavicon(PNG_A);
      const bank = await newBank('https://a.example.com/login');
      const same = await ctx.agent
        .put(`/api/banks/${bank.id}`)
        .send({ name: bank.name, login_url: 'https://a.example.com/autre' });
      expect(same.body.logo).toBe(bank.logo);
      const cleared = await ctx.agent
        .put(`/api/banks/${bank.id}`)
        .send({ name: bank.name, login_url: null });
      expect(cleared.body.logo).toBe(bank.logo);
      expect(cleared.body.login_url).toBeNull();
    });

    it('PUT / ne touche jamais un logo envoyé à la main', async () => {
      const bank = await newBank();
      const up = await ctx.agent
        .post(`/api/banks/${bank.id}/logo`)
        .attach('logo', PNG_A, { filename: 'logo.png', contentType: 'image/png' });
      expect(up.body.logo_source).toBe('upload');
      expect(up.body.logo).toMatch(
        new RegExp(String.raw`^/logos/${bank.name.toLowerCase()}-${bank.id}-\d+\.png$`),
      );
      stubFavicon(PNG_B);
      const res = await ctx.agent
        .put(`/api/banks/${bank.id}`)
        .send({ name: bank.name, login_url: 'https://c.example.com' });
      expect(res.body.logo).toBe(up.body.logo);
      expect(res.body.logo_source).toBe('upload');
      expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    });

    it('POST /:id/logo supprime l’ancien fichier', async () => {
      stubFavicon(PNG_A);
      const bank = await newBank('https://a.example.com');
      const up = await ctx.agent
        .post(`/api/banks/${bank.id}/logo`)
        .attach('logo', PNG_B, { filename: 'logo.png', contentType: 'image/png' });
      expect(up.status).toBe(200);
      expect(fs.existsSync(fileOf(bank.logo))).toBe(false);
      expect(fs.existsSync(fileOf(up.body.logo))).toBe(true);
    });

    it.each([
      ['identiques', PNG_A, true],
      ['différents', PNG_B, false],
    ])('GET /:id/logo/remote : octets %s', async (_label, remote, same) => {
      stubFavicon(PNG_A);
      const bank = await newBank('https://a.example.com');
      stubFavicon(remote);
      const res = await ctx.agent.get(`/api/banks/${bank.id}/logo/remote`);
      expect(res.status).toBe(200);
      expect(res.body.same).toBe(same);
      expect(res.body.logo).toBe(`data:image/png;base64,${remote.toString('base64')}`);
    });

    it('GET /:id/logo/remote : same est false sans logo enregistré', async () => {
      stubFavicon(null);
      const bank = await newBank('https://a.example.com');
      stubFavicon(PNG_A);
      const res = await ctx.agent.get(`/api/banks/${bank.id}/logo/remote`);
      expect(res.body.same).toBe(false);
    });

    it('GET /:id/logo/remote : same est false si le fichier est absent', async () => {
      stubFavicon(PNG_A);
      const bank = await newBank('https://a.example.com');
      fs.unlinkSync(fileOf(bank.logo));
      const res = await ctx.agent.get(`/api/banks/${bank.id}/logo/remote`);
      expect(res.body.same).toBe(false);
    });

    it.each(['get', 'post'] as const)('%s /:id/logo/remote : 404 banque inconnue', async (verb) => {
      const res = await ctx.agent[verb]('/api/banks/99999/logo/remote');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('bank.not_found');
    });

    it.each(['get', 'post'] as const)('%s /:id/logo/remote : 400 sans URL', async (verb) => {
      const bank = await newBank();
      const res = await ctx.agent[verb](`/api/banks/${bank.id}/logo/remote`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('bank.no_login_url');
    });

    it.each(['get', 'post'] as const)(
      '%s /:id/logo/remote : 502 si le site est injoignable',
      async (verb) => {
        stubFavicon(PNG_A);
        const bank = await newBank('https://a.example.com');
        stubFavicon(null);
        const res = await ctx.agent[verb](`/api/banks/${bank.id}/logo/remote`);
        expect(res.status).toBe(502);
        expect(res.body.error.code).toBe('bank.logo_fetch_failed');
      },
    );

    it('POST /:id/logo/remote remplace même un logo envoyé à la main', async () => {
      stubFavicon(PNG_A);
      const bank = await newBank('https://a.example.com');
      const up = await ctx.agent
        .post(`/api/banks/${bank.id}/logo`)
        .attach('logo', PNG_A, { filename: 'logo.png', contentType: 'image/png' });
      stubFavicon(PNG_B);
      const res = await ctx.agent.post(`/api/banks/${bank.id}/logo/remote`);
      expect(res.status).toBe(200);
      expect(res.body.logo_source).toBe('auto');
      expect(res.body.logo).not.toBe(up.body.logo);
      expect(fs.existsSync(fileOf(up.body.logo))).toBe(false);
      expect(fs.readFileSync(fileOf(res.body.logo))).toEqual(PNG_B);
    });
  });

  it('POST / crée une banque avec un sort_order défini', async () => {
    const res = await ctx.agent.post('/api/banks').send({ name: 'NewOrderBank' });
    expect(res.status).toBe(201);
    expect(typeof res.body.sort_order).toBe('number');
  });
});
