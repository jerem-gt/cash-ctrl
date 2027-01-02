import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { useDashboardData } from '@/features/dashboard/hooks/useDashboardData';
import { monthLabel } from '@/lib/format';
import { ACCOUNTS, LOAN_ACCOUNT } from '@/tests/fixtures';
import { createHookWrapper } from '@/tests/helpers/hookWrapper';
import { server } from '@/tests/msw/server';

const STATS = {
  month_income: 3000,
  month_expense: 1200,
  monthly: [
    { income: 2500, expense: 1000 },
    { income: 3000, expense: 1200 },
  ],
  expenses_by_category: [
    { category_id: 3, category: 'Alimentation', amount: 500 },
    { category_id: null, category: '', amount: 700 },
  ],
  recent: [],
  to_validate: [],
  upcoming: [],
};

describe('useDashboardData', () => {
  it('isLoading démarre à true puis passe à false', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it('calcule bilan = monthIncome - monthExpense', async () => {
    server.use(http.get('/api/stats', () => HttpResponse.json(STATS)));
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.monthIncome).toBe(3000);
    expect(result.current.monthExpense).toBe(1200);
    expect(result.current.bilan).toBe(1800);
  });

  it('déduit le capital restant dû des prêts du solde total', async () => {
    server.use(
      http.get('/api/accounts', () =>
        HttpResponse.json([
          { ...ACCOUNTS[0], balance: 20000, balance_stocks: 0 },
          { ...LOAN_ACCOUNT, balance: -11650 },
        ]),
      ),
    );
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.totalBalance).toBe(8800));
  });

  it('construit catData depuis expenses_by_category', async () => {
    server.use(http.get('/api/stats', () => HttpResponse.json(STATS)));
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.catData).toHaveLength(2);
    expect(result.current.catData[0]).toMatchObject({
      name: 'Alimentation',
      categoryId: 3,
      value: 500,
    });
    expect(result.current.catData[1]).toMatchObject({ name: '', categoryId: null, value: 700 });
  });

  it('construit barData depuis monthly avec des libellés de mois', async () => {
    server.use(http.get('/api/stats', () => HttpResponse.json(STATS)));
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.barData).toHaveLength(2);
    expect(result.current.barData[0]).toMatchObject({ Revenus: 2500, Depenses: 1000 });
    expect(typeof result.current.barData[0].month).toBe('string');
    expect(result.current.barData[0].month.length).toBeGreaterThan(0);
  });

  it('étiquette correctement les mois quand monthly contient 3 éléments', async () => {
    const three = { ...STATS, monthly: [{ income: 1, expense: 1 }, ...STATS.monthly] };
    server.use(http.get('/api/stats', () => HttpResponse.json(three)));
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.barData.map((b) => b.month)).toEqual([
      monthLabel(2),
      monthLabel(1),
      monthLabel(0),
    ]);
  });

  it('hasReimbursements est true si des remboursements sont en attente', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasReimbursements).toBe(true);
  });

  it('hasReimbursements est false si pending et recent sont vides', async () => {
    server.use(
      http.get('/api/reimbursements/pending', () => HttpResponse.json([])),
      http.get('/api/reimbursements/recent', () => HttpResponse.json([])),
    );
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasReimbursements).toBe(false);
  });

  it('expose les comptes et la logoMap', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.accounts.length).toBeGreaterThan(0);
    expect(result.current.logoMap).toBeDefined();
  });

  it('expose forecastAlerts : uniquement les comptes avec goes_negative_on', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.forecastAlerts).toHaveLength(1));
    expect(result.current.forecastAlerts[0].account_id).toBe(1);
  });

  it('forecastAlerts est vide quand aucun compte ne passe en négatif', async () => {
    server.use(
      http.get('/api/stats/forecast', () =>
        HttpResponse.json({
          horizon: 90,
          accounts: [
            {
              account_id: 1,
              account_name: 'Compte test',
              bank_id: 1,
              current_balance: 150000,
              points: [{ date: '2026-07-07', balance: 150000 }],
              goes_negative_on: null,
            },
          ],
        }),
      ),
    );
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDashboardData(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.forecastAlerts).toEqual([]);
  });
});
