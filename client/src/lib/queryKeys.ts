import type { TransactionFilters } from '@cashctrl/types';

export const queryKeys = {
  accounts: () => ['accounts'] as const,
  accountTypes: () => ['account-types'] as const,
  banks: () => ['banks'] as const,
  categories: () => ['categories'] as const,
  paymentMethods: () => ['payment-methods'] as const,
  scheduled: () => ['scheduled'] as const,
  settings: () => ['settings'] as const,
  users: () => ['users'] as const,
  me: () => ['me'] as const,
  setupStatus: () => ['setup-status'] as const,
  trustedDevices: () => ['trusted-devices'] as const,
  version: () => ['version'] as const,
  dashboardStats: () => ['dashboard-stats'] as const,
  balanceHistory: () => ['balance-history'] as const,
  wealthEvolution: () => ['wealth-evolution'] as const,
  profitability: () => ['profitability'] as const,
  brokerSummary: () => ['broker-summary'] as const,
  reportYears: () => ['report-years'] as const,
  report: (year: number, accountId?: number) => ['report', year, accountId] as const,
  forecast: (horizon: number, accountId?: number) => ['forecast', horizon, accountId] as const,
  forecastAll: () => ['forecast'] as const,
  accountBalanceHistory: (accountId: number, days: number) =>
    ['account-balance-history', accountId, days] as const,
  accountBalanceHistoryAll: () => ['account-balance-history'] as const,

  frequentTransactions: (accountId: number) => ['frequent-transactions', accountId] as const,
  frequentTransactionsAll: () => ['frequent-transactions'] as const,

  transactions: {
    all: () => ['transactions'] as const,
    list: (filters?: TransactionFilters) => ['transactions', filters] as const,
  },

  stocks: {
    positions: {
      all: () => ['stock-positions'] as const,
      byAccount: (accountId: number) => ['stock-positions', accountId] as const,
    },
    operationsAll: () => ['stock-operations'] as const,
    operations: (accountId: number) => ['stock-operations', accountId] as const,
    search: (query: string) => ['stock-search', query] as const,
    cachedTickers: () => ['stock-cached-tickers'] as const,
  },

  insurance: {
    positions: (accountId: number) => ['insurance', 'positions', accountId] as const,
    operations: (accountId: number) => ['insurance', 'operations', accountId] as const,
    supports: (accountId: number) => ['insurance', 'supports', accountId] as const,
  },

  loans: {
    byAccount: (accountId: number) => ['loans', 'account', accountId] as const,
    installments: (loanId: number | undefined) => ['loans', 'installments', loanId] as const,
  },

  reimbursements: {
    byTransaction: (transactionId: number) => ['reimbursements', transactionId] as const,
    pending: () => ['reimbursements', 'pending'] as const,
    recent: () => ['reimbursements', 'recent'] as const,
  },

  tax: {
    years: () => ['tax', 'years'] as const,
    year: (year: number | undefined) => ['tax', 'year', year] as const,
  },

  categorizationRules: {
    list: () => ['categorization-rules', 'list'] as const,
    match: (description: string) => ['categorization-rules', 'match', description] as const,
  },

  search: (q: string) => ['search', q] as const,
};
