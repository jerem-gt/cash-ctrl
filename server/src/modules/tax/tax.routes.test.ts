import { beforeAll, describe, expect, it } from 'vitest';

import { seedTaxData } from '../../db/seeds/tax.seed.js';
import { createTestContext, type TestContext } from '../../tests/helpers/testApp.js';
import type { TaxYearData } from './tax.types.js';

describe('/api/tax', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  describe('GET /years', () => {
    it('retourne la liste des années disponibles', async () => {
      const res = await ctx.agent.get('/api/tax/years');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toContain(2024);
      expect(res.body).toContain(2025);
    });

    it('retourne les années en ordre décroissant', async () => {
      const res = await ctx.agent.get('/api/tax/years');
      expect(res.status).toBe(200);
      const years: number[] = res.body;
      for (let i = 1; i < years.length; i++) {
        expect(years[i]).toBeLessThan(years[i - 1]);
      }
    });

    it('retourne 401 sans authentification', async () => {
      const { default: supertest } = await import('supertest');
      const unauthAgent = supertest(ctx.app);
      const res = await unauthAgent.get('/api/tax/years');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /:year', () => {
    it('retourne les données fiscales pour 2024', async () => {
      const res = await ctx.agent.get('/api/tax/2024');
      expect(res.status).toBe(200);
      expect(res.body.year).toBe(2024);
      expect(res.body.params).toBeDefined();
      expect(res.body.brackets).toBeDefined();
    });

    it('retourne 5 tranches pour 2024', async () => {
      const res = await ctx.agent.get('/api/tax/2024');
      expect(res.status).toBe(200);
      expect(res.body.brackets).toHaveLength(5);
    });

    it.each([
      [2024, [11497, 29315, 83823, 180294], 504, 14426, 43992, false],
      [2025, [11600, 29579, 84577, 181917], 509, 14555, 46368, false],
      [2026, [11855, 30230, 86438, 185919], 520, 14875, 47100, false],
      // Barème des revenus 2027 pas encore voté : celui de 2026 sert d'estimation
      [2027, [11855, 30230, 86438, 185919], 520, 14875, 48060, true],
    ])(
      'revenus %i : barème voté en fin d’année et PASS de l’année précédente',
      async (year, thresholds, min, max, pass, is_provisional) => {
        const res = await ctx.agent.get(`/api/tax/${year}`);
        expect(res.status).toBe(200);
        const { brackets, params } = res.body as TaxYearData;
        expect(brackets.map((b) => b.min_income)).toEqual([0, ...thresholds]);
        expect(brackets.map((b) => b.max_income)).toEqual([...thresholds, null]);
        expect(brackets.map((b) => b.rate)).toEqual([0, 11, 30, 41, 45]);
        expect(params).toMatchObject({
          abattement_rate: 0.1,
          abattement_min: min,
          abattement_max: max,
          pass,
          is_provisional,
        });
      },
    );

    it('le seed corrige les valeurs déjà en base sans les dupliquer', async () => {
      ctx.db.prepare('UPDATE tax_year_params SET pass_cents = 1 WHERE year = 2026').run();
      ctx.db.prepare('UPDATE tax_brackets SET min_income_cents = 7 WHERE year = 2026').run();
      seedTaxData(ctx.db);
      const { brackets, params } = (await ctx.agent.get('/api/tax/2026')).body as TaxYearData;
      expect(params.pass).toBe(47100);
      expect(brackets.map((b) => b.min_income)).toEqual([0, 11855, 30230, 86438, 185919]);
    });

    it('retourne 404 pour une année sans barème', async () => {
      const res = await ctx.agent.get('/api/tax/1999');
      expect(res.status).toBe(404);
    });

    it('retourne 400 pour une année non numérique', async () => {
      const res = await ctx.agent.get('/api/tax/abc');
      expect(res.status).toBe(400);
    });

    it('retourne 401 sans authentification', async () => {
      const { default: supertest } = await import('supertest');
      const unauthAgent = supertest(ctx.app);
      const res = await unauthAgent.get('/api/tax/2024');
      expect(res.status).toBe(401);
    });
  });
});
