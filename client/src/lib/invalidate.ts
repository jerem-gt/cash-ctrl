import type { QueryClient } from '@tanstack/react-query';

import { fireAndForget } from '@/lib/async';
import { queryKeys } from '@/lib/queryKeys';

function invalidateAll(qc: QueryClient, keys: readonly (readonly unknown[])[]) {
  for (const queryKey of keys) fireAndForget(qc.invalidateQueries({ queryKey }));
}

// Tout ce qui dépend des soldes de comptes.
export function invalidateBalances(qc: QueryClient) {
  invalidateAll(qc, [
    queryKeys.accounts(),
    queryKeys.dashboardStats(),
    queryKeys.forecastAll(),
    queryKeys.accountBalanceHistoryAll(),
    queryKeys.balanceHistory(),
    queryKeys.profitability(),
    queryKeys.brokerSummary(),
  ]);
}

export function invalidateTransactions(qc: QueryClient) {
  invalidateAll(qc, [
    queryKeys.transactions.all(),
    queryKeys.frequentTransactionsAll(),
    queryKeys.brokerSummary(),
  ]);
}

// Les libellés de catégories et sous-catégories figurent dans la synthèse courtier.
export function invalidateBrokerSummary(qc: QueryClient) {
  invalidateAll(qc, [queryKeys.brokerSummary()]);
}

export function invalidateFrequentTransactions(qc: QueryClient) {
  invalidateAll(qc, [queryKeys.frequentTransactionsAll()]);
}

// Positions et opérations de bourse, tous comptes confondus.
export function invalidatePortfolio(qc: QueryClient) {
  invalidateAll(qc, [queryKeys.stocks.positions.all(), queryKeys.stocks.operationsAll()]);
}
