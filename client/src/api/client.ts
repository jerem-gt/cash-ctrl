import type {
  Account,
  AccountBalanceHistoryResponse,
  AccountProfitability,
  AccountType,
  AppVersion,
  ArbitragePayload,
  BackupFile,
  BackupRunResult,
  BalanceHistoryData,
  Bank,
  BrokerSummary,
  CachedStockTicker,
  Category,
  CreateLoanPayload,
  CreateSupportPayload,
  CreateTransactionPayload,
  CreateTransferPayload,
  DashboardStats,
  ForecastResponse,
  FrequentTransaction,
  ImportExecuteBody,
  ImportResult,
  InsuranceFlowPayload,
  InsuranceOperation,
  InsuranceSupport,
  InsuranceSupportView,
  InteretsPayload,
  JsonFullImportResult,
  Loan,
  LoanInstallment,
  LoginResponse,
  PaginatedTransactions,
  PaymentMethod,
  PendingReimbursement,
  Reimbursement,
  ReimbursementStatus,
  ReportData,
  RevaloriserPayload,
  ScheduledPayload,
  ScheduledTransaction,
  SearchResponse,
  SessionResponse,
  SettingsUpdate,
  SetupStatusResponse,
  StockOperation,
  StockOperationPayload,
  StockPosition,
  StockPrice,
  StockSearchResult,
  Subcategory,
  SystemRefsPayload,
  TaxYearData,
  TotpSetupResponse,
  Transaction,
  TransactionFilters,
  TransferStockPayload,
  TrustedDeviceItem,
  UpdateLoanPayload,
  UpdateOperationPayload,
  UpdateTransactionPayload,
  UpdateTransferPayload,
  UserItem,
  UserSettings,
  WealthEvolutionYear,
} from '@cashctrl/types';

import i18n from '@/i18n';

/** Corps d'erreur structuré renvoyé par l'API (cf. server/src/lib/errorCodes.ts). */
export interface ApiErrorField {
  path: string;
  code: string;
  params?: Record<string, string | number>;
  message: string;
}
export interface ApiErrorBody {
  code: string;
  message: string;
  params?: Record<string, string | number>;
  fields?: ApiErrorField[];
}

/** Erreur API : `message` est déjà traduit ; `body` porte la forme structurée (fields, etc.). */
export class ApiError extends Error {
  readonly status: number;
  readonly body?: ApiErrorBody;
  constructor(message: string, status: number, body?: ApiErrorBody) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return typeof value === 'object' && value !== null && 'code' in value && 'message' in value;
}

/** Traduit un code via le namespace i18n `errors`, avec repli sur le message FR du serveur. */
function translateCode(
  code: string,
  message: string,
  params?: Record<string, string | number>,
): string {
  return i18n.t(`errors:${code}`, { ...params, defaultValue: message });
}

/** Traduit un champ d'erreur de validation (utilisé pour l'affichage par ligne, ex. import). */
export function translateErrorField(field: ApiErrorField): string {
  return translateCode(field.code, field.message, field.params);
}

/** Repli legacy pour les erreurs encore renvoyées en chaîne/arbre (ex. import QIF). */
function extractError(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.filter(Boolean).join(', ');
  if (typeof value === 'object' && value !== null) {
    const messages: string[] = [];
    for (const [key, val] of Object.entries(value)) {
      if (key === '_errors' && Array.isArray(val))
        messages.push(...(val as string[]).filter(Boolean));
      else {
        const nested = extractError(val);
        if (nested) messages.push(nested);
      }
    }
    return messages.join(' · ');
  }
  return '';
}

function formatError(error: unknown): string {
  if (isApiErrorBody(error)) {
    if (error.fields && error.fields.length > 0) {
      return error.fields.map(translateErrorField).join(' · ');
    }
    return translateCode(error.code, error.message, error.params);
  }
  return extractError(error);
}

async function parseResponse<T>(res: Response): Promise<T> {
  // Pas de corps (204) : la promesse se résout sans valeur.
  if (res.status === 204) {
    return undefined as T;
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const raw = (data as { error?: unknown }).error;
    const message = formatError(raw) || i18n.t('errors:common.internal');
    throw new ApiError(message, res.status, isApiErrorBody(raw) ? raw : undefined);
  }
  return data as T;
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(i18n.t('errors:common.network'), 0);
  }
  return parseResponse<T>(res);
}

/** Utilisateur connecté (iso shelf-ctrl). */
export type MeData = SessionResponse;

export type Lang = 'fr' | 'en';

export interface ProfileUpdatePayload {
  currentPassword: string;
  username?: string;
  email?: string | null;
}

export interface UserUpdatePayload {
  username?: string;
  password?: string;
  email?: string | null;
  isAdmin?: boolean;
}

// Auth
export const authApi = {
  me: () => request<MeData>('GET', '/api/auth/me'),
  login: (username: string, password: string) =>
    request<LoginResponse>('POST', '/api/auth/login', { username, password }),
  logout: () => request<void>('POST', '/api/auth/logout'),
  changePassword: (current: string, next: string) =>
    request<void>('POST', '/api/auth/change-password', { current, next }),
  setup2fa: () => request<TotpSetupResponse>('POST', '/api/auth/2fa/setup'),
  enable2fa: (code: string) => request<void>('POST', '/api/auth/2fa/enable', { code }),
  disable2fa: (password: string) => request<void>('POST', '/api/auth/2fa/disable', { password }),
  verifyTotp: (code: string, remember = false) =>
    request<MeData>('POST', '/api/auth/2fa/verify', { code, remember }),
  devices: async () =>
    (await request<{ items: TrustedDeviceItem[] }>('GET', '/api/auth/devices')).items,
  forgetDevice: (id: number) => request<void>('DELETE', `/api/auth/devices/${id}`),
  forgetAllDevices: () => request<void>('DELETE', '/api/auth/devices'),
  setupStatus: () => request<SetupStatusResponse>('GET', '/api/auth/setup'),
  setup: (payload: { token: string; username: string; password: string; lang: Lang }) =>
    request<MeData>('POST', '/api/auth/setup', payload),
  updateProfile: (payload: ProfileUpdatePayload) =>
    request<MeData>('PATCH', '/api/auth/profile', payload),
  forgotPassword: (identifier: string, lang: Lang) =>
    request<void>('POST', '/api/auth/password/forgot', { identifier, lang }),
  resetPassword: (token: string, password: string) =>
    request<void>('POST', '/api/auth/password/reset', { token, password }),
  testEmail: (lang: Lang) => request<void>('POST', '/api/auth/test-email', { lang }),
};

// Users (admin only)
export const usersApi = {
  list: async () => (await request<{ items: UserItem[] }>('GET', '/api/users')).items,
  create: (payload: { username: string; password: string; email?: string; lang: Lang }) =>
    request<UserItem>('POST', '/api/users', payload),
  update: (id: number, payload: UserUpdatePayload) =>
    request<UserItem>('PATCH', `/api/users/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/users/${id}`),
  disable2fa: (id: number) => request<void>('DELETE', `/api/users/${id}/2fa`),
};

// Banks
export const banksApi = {
  list: () => request<Bank[]>('GET', '/api/banks'),
  create: (payload: { name: string; login_url?: string | null }) =>
    request<Bank>('POST', '/api/banks', payload),
  update: (id: number, payload: { name: string; login_url?: string | null }) =>
    request<Bank>('PUT', `/api/banks/${id}`, payload),
  reorder: (items: { id: number; sort_order: number }[]) =>
    request<void>('PUT', '/api/banks/reorder', items),
  remove: (id: number) => request<void>('DELETE', `/api/banks/${id}`),
  uploadLogo: async (id: number, file: File): Promise<Bank> => {
    const fd = new FormData();
    fd.append('logo', file);
    const res = await fetch(`/api/banks/${id}/logo`, { method: 'POST', body: fd });
    return parseResponse<Bank>(res);
  },
  fetchRemoteLogo: (id: number) =>
    request<{ logo: string; same: boolean }>('GET', `/api/banks/${id}/logo/remote`),
  applyRemoteLogo: (id: number) => request<Bank>('POST', `/api/banks/${id}/logo/remote`),
};

// Account types
export type AccountTypePayload = Pick<AccountType, 'name' | 'envelope_type' | 'availability'>;

export const accountTypesApi = {
  list: () => request<AccountType[]>('GET', '/api/account-types'),
  create: (payload: AccountTypePayload) =>
    request<AccountType>('POST', '/api/account-types', payload),
  update: (id: number, payload: AccountTypePayload) =>
    request<AccountType>('PUT', `/api/account-types/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/account-types/${id}`),
};

type AccountPayload = {
  name: string;
  bank_id: number | null;
  account_type_id: number | null;
  initial_balance: number;
  opening_date: string | null;
};

// Accounts
export const accountsApi = {
  list: () => request<Account[]>('GET', '/api/accounts'),
  create: (payload: AccountPayload) => request<Account>('POST', '/api/accounts', payload),
  update: (id: number, payload: AccountPayload) =>
    request<Account>('PUT', `/api/accounts/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/accounts/${id}`),
  close: (id: number, payload: { closed_at: string; transfer_to_account_id?: number }) =>
    request<Account>('POST', `/api/accounts/${id}/close`, payload),
  reopen: (id: number) => request<Account>('POST', `/api/accounts/${id}/reopen`),
  frequentTransactions: (id: number) =>
    request<FrequentTransaction[]>('GET', `/api/accounts/${id}/frequent-transactions`),
  setFavorite: (id: number, favorite: boolean) =>
    request<Account>('PUT', `/api/accounts/${id}/favorite`, { favorite }),
  reorderFavorites: (items: { id: number; favorite_order: number }[]) =>
    request<void>('PUT', '/api/accounts/favorites/reorder', items),
};

// Categories
export const categoriesApi = {
  list: () => request<Category[]>('GET', '/api/categories'),
  create: (payload: { name: string; icon: string }) =>
    request<Category>('POST', '/api/categories', payload),
  update: (id: number, payload: { name: string; icon: string }) =>
    request<Category>('PUT', `/api/categories/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/categories/${id}`),
};

// Subcategories
export const subcategoriesApi = {
  list: () => request<Category[]>('GET', '/api/subcategories'),
  create: (payload: { name: string; category_id: number }) =>
    request<Subcategory>('POST', '/api/subcategories', payload),
  update: (id: number, payload: { name: string }) =>
    request<Subcategory>('PUT', `/api/subcategories/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/subcategories/${id}`),
};

// Payment methods
export const paymentMethodsApi = {
  list: () => request<PaymentMethod[]>('GET', '/api/payment-methods'),
  create: (payload: { name: string; icon: string }) =>
    request<PaymentMethod>('POST', '/api/payment-methods', payload),
  update: (id: number, payload: { name: string; icon: string }) =>
    request<PaymentMethod>('PUT', `/api/payment-methods/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/payment-methods/${id}`),
};

// Transfers
export const transfersApi = {
  create: (payload: CreateTransferPayload) =>
    request<{ expense: Transaction; income: Transaction }>('POST', '/api/transfers', payload),
  update: (id: number, payload: UpdateTransferPayload) =>
    request<Transaction>('PUT', `/api/transfers/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/transfers/${id}`),
};

// Scheduled transactions
export const scheduledApi = {
  list: () => request<ScheduledTransaction[]>('GET', '/api/scheduled'),
  create: (payload: ScheduledPayload) =>
    request<ScheduledTransaction>('POST', '/api/scheduled', payload),
  update: (id: number, payload: ScheduledPayload) =>
    request<ScheduledTransaction>('PUT', `/api/scheduled/${id}`, payload),
  remove: (id: number) => request<void>('DELETE', `/api/scheduled/${id}`),
};

// User settings
export const settingsApi = {
  get: () => request<UserSettings>('GET', '/api/settings'),
  update: (payload: SettingsUpdate) => request<UserSettings>('PUT', '/api/settings', payload),
  updateSystemRefs: (payload: SystemRefsPayload) =>
    request<UserSettings>('PATCH', '/api/settings/system-refs', payload),
};

// Backup
export const backupApi = {
  list: () => request<BackupFile[]>('GET', '/api/backup/list'),
  run: () => request<BackupRunResult>('POST', '/api/backup/run'),
  downloadUrl: (filename: string) => `/api/backup/${encodeURIComponent(filename)}`,
};

// Version
export const versionApi = {
  get: () => request<AppVersion>('GET', '/api/version'),
};

// Stocks
export const stocksApi = {
  positions: (accountId: number) =>
    request<StockPosition[]>('GET', `/api/stocks/${accountId}/positions`),
  operations: (accountId: number) =>
    request<StockOperation[]>('GET', `/api/stocks/${accountId}/operations`),
  buy: (accountId: number, payload: StockOperationPayload) =>
    request<{ operation: StockOperation; transaction_id: number }>(
      'POST',
      `/api/stocks/${accountId}/buy`,
      payload,
    ),
  sell: (accountId: number, payload: StockOperationPayload) =>
    request<{ operation: StockOperation; transaction_id: number }>(
      'POST',
      `/api/stocks/${accountId}/sell`,
      payload,
    ),
  search: (q: string) =>
    request<StockSearchResult[]>('GET', `/api/stocks/search?q=${encodeURIComponent(q)}`),
  price: (ticker: string) => request<StockPrice>('GET', `/api/stocks/price/${ticker}`),
  refreshPrices: () => request<void>('POST', '/api/stocks/prices/refresh'),
  cachedTickers: () => request<CachedStockTicker[]>('GET', '/api/stocks/tickers'),
  deleteTicker: (ticker: string) =>
    request<void>('DELETE', `/api/stocks/tickers/${encodeURIComponent(ticker)}`),
  renameTicker: (ticker: string, newTicker: string) =>
    request<void>('PUT', `/api/stocks/tickers/${encodeURIComponent(ticker)}`, {
      new_ticker: newTicker,
    }),
  updateOperation: (accountId: number, operationId: number, payload: UpdateOperationPayload) =>
    request<StockOperation>('PUT', `/api/stocks/${accountId}/operations/${operationId}`, payload),
  transfer: (accountId: number, payload: TransferStockPayload) =>
    request<{ outOperation: StockOperation; inOperation: StockOperation }>(
      'POST',
      `/api/stocks/${accountId}/transfer`,
      payload,
    ),
};

// Insurance
export const insuranceApi = {
  supports: (accountId: number) =>
    request<InsuranceSupport[]>('GET', `/api/insurance/${accountId}/supports`),
  createSupport: (accountId: number, payload: CreateSupportPayload) =>
    request<InsuranceSupport>('POST', `/api/insurance/${accountId}/supports`, payload),
  deleteSupport: (accountId: number, supportId: number) =>
    request<void>('DELETE', `/api/insurance/${accountId}/supports/${supportId}`),
  deleteOperation: (accountId: number, operationId: number) =>
    request<void>('DELETE', `/api/insurance/${accountId}/operations/${operationId}`),
  updateOperation: (
    accountId: number,
    operationId: number,
    payload: { amount: number; fees: number; social_fees?: number; date: string },
  ) =>
    request<InsuranceOperation>(
      'PUT',
      `/api/insurance/${accountId}/operations/${operationId}`,
      payload,
    ),
  positions: (accountId: number) =>
    request<InsuranceSupportView[]>('GET', `/api/insurance/${accountId}/positions`),
  operations: (accountId: number) =>
    request<InsuranceOperation[]>('GET', `/api/insurance/${accountId}/operations`),
  versement: (accountId: number, payload: InsuranceFlowPayload) =>
    request<{ operation: InsuranceOperation; transaction_id: number }>(
      'POST',
      `/api/insurance/${accountId}/versement`,
      payload,
    ),
  rachat: (accountId: number, payload: InsuranceFlowPayload) =>
    request<{ operation: InsuranceOperation; transaction_id: number }>(
      'POST',
      `/api/insurance/${accountId}/rachat`,
      payload,
    ),
  arbitrage: (accountId: number, payload: ArbitragePayload) =>
    request<{ outOperation: InsuranceOperation; inOperation: InsuranceOperation }>(
      'POST',
      `/api/insurance/${accountId}/arbitrage`,
      payload,
    ),
  interets: (accountId: number, payload: InteretsPayload) =>
    request<{ operation: InsuranceOperation; transaction_id: number }>(
      'POST',
      `/api/insurance/${accountId}/interets`,
      payload,
    ),
  revaloriser: (accountId: number, payload: RevaloriserPayload) =>
    request<{ operation: InsuranceOperation }>(
      'POST',
      `/api/insurance/${accountId}/revalorisation`,
      payload,
    ),
};

// Tax
export const taxApi = {
  years: () => request<number[]>('GET', '/api/tax/years'),
  yearData: (year: number) => request<TaxYearData>('GET', `/api/tax/${year}`),
};

// Stats
const centsToEuros = (cents: number) => cents / 100;

export const statsApi = {
  dashboard: () => request<DashboardStats>('GET', '/api/stats'),
  balanceHistory: () => request<BalanceHistoryData>('GET', '/api/stats/balance-history'),
  wealthEvolution: () => request<WealthEvolutionYear[]>('GET', '/api/stats/wealth-evolution'),
  profitability: () => request<AccountProfitability[]>('GET', '/api/stats/profitability'),
  brokerSummary: () => request<BrokerSummary>('GET', '/api/stats/broker-summary'),
  reportYears: () => request<number[]>('GET', '/api/stats/report-years'),
  report: (params: { year: number; account_id?: number }) => {
    const qs = new URLSearchParams({ year: String(params.year) });
    if (params.account_id != null) qs.set('account_id', String(params.account_id));
    return request<ReportData>('GET', `/api/stats/report?${qs.toString()}`);
  },
  // Le serveur renvoie les montants en centimes (cf. forecast.repo.ts) ; on
  // convertit ici en euros pour rester cohérent avec le reste du client.
  forecast: async (horizon: 30 | 90, accountId?: number): Promise<ForecastResponse> => {
    const qs = new URLSearchParams({ horizon: String(horizon) });
    if (accountId !== undefined) qs.set('account_id', String(accountId));
    const raw = await request<ForecastResponse>('GET', `/api/stats/forecast?${qs.toString()}`);
    return {
      horizon: raw.horizon,
      accounts: raw.accounts.map((a) => ({
        ...a,
        current_balance: centsToEuros(a.current_balance),
        points: a.points.map((p) => ({ ...p, balance: centsToEuros(p.balance) })),
        overdue_points: a.overdue_points?.map((p) => ({ ...p, balance: centsToEuros(p.balance) })),
      })),
    };
  },
  accountBalanceHistory: async (
    accountId: number,
    days: 30 | 90 | 365,
  ): Promise<AccountBalanceHistoryResponse> => {
    const raw = await request<AccountBalanceHistoryResponse>(
      'GET',
      `/api/stats/accounts/${accountId}/balance-history?days=${days}`,
    );
    return {
      ...raw,
      points: raw.points.map((p) => ({ ...p, balance: centsToEuros(p.balance) })),
    };
  },
};

// Loans
export const loansApi = {
  create: (payload: CreateLoanPayload) => request<Loan>('POST', '/api/loans', payload),
  update: (loanId: number, payload: UpdateLoanPayload) =>
    request<Loan>('PATCH', `/api/loans/${loanId}`, payload),
  getByAccount: (accountId: number) => request<Loan>('GET', `/api/loans/account/${accountId}`),
  getInstallments: (loanId: number) =>
    request<LoanInstallment[]>('GET', `/api/loans/${loanId}/installments`),
  updateInstallment: (
    loanId: number,
    installmentId: number,
    data: { due_date: string; total_amount: number },
  ) =>
    request<LoanInstallment>('PATCH', `/api/loans/${loanId}/installments/${installmentId}`, data),
};

// Reimbursements
export const reimbursementsApi = {
  pending: () => request<PendingReimbursement[]>('GET', '/api/reimbursements/pending'),
  recent: () => request<PendingReimbursement[]>('GET', '/api/reimbursements/recent'),
  list: (transactionId: number) =>
    request<Reimbursement[]>('GET', `/api/reimbursements/${transactionId}`),
  link: (transactionId: number, linked_transaction_id: number, attributed_amount?: number) =>
    request<Reimbursement[]>('POST', `/api/reimbursements/${transactionId}`, {
      linked_transaction_id,
      ...(attributed_amount != null && { attributed_amount }),
    }),
  updateAmount: (transactionId: number, linkedId: number, attributed_amount: number | null) =>
    request<Reimbursement[]>('PATCH', `/api/reimbursements/${transactionId}/${linkedId}`, {
      attributed_amount,
    }),
  unlink: (transactionId: number, linkedId: number) =>
    request<void>('DELETE', `/api/reimbursements/${transactionId}/${linkedId}`),
  setStatus: (transactionId: number, reimbursement_status: ReimbursementStatus) =>
    request<Transaction>('PATCH', `/api/reimbursements/${transactionId}/status`, {
      reimbursement_status,
    }),
};

// Import
export const importApi = {
  executeStructured: (body: ImportExecuteBody) =>
    request<ImportResult>('POST', '/api/import/structured', body),
  executeJsonFull: (body: unknown) =>
    request<JsonFullImportResult>('POST', '/api/import/json-full', body),
};

// Transactions
const TX_VALUE_KEYS = [
  'account_id',
  'type',
  'category_id',
  'subcategory_id',
  'description_contains',
  'date_from',
  'date_to',
  'amount_min',
  'amount_max',
  'payment_method_id',
  'validated',
  'scheduled_id',
  'page',
  'limit',
] as const;
const TX_FLAG_KEYS = ['exclude_transfers', 'exclude_linked_reimbursements'] as const;

function buildTransactionUrl(filters: TransactionFilters = {}): string {
  const params = new URLSearchParams();
  for (const key of TX_VALUE_KEYS) {
    const value = filters[key];
    // Les chaînes vides (description, dates) sont omises
    if (value != null && value !== '') params.set(key, String(value));
  }
  for (const key of TX_FLAG_KEYS) {
    if (filters[key]) params.set(key, 'true');
  }
  return ['/api/transactions', params.toString()].filter(Boolean).join('?');
}

export const transactionsApi = {
  list: (filters?: TransactionFilters) =>
    request<PaginatedTransactions>('GET', buildTransactionUrl(filters)),
  create: (payload: CreateTransactionPayload) =>
    request<Transaction>('POST', '/api/transactions', payload),
  update: (id: number, payload: UpdateTransactionPayload) =>
    request<Transaction>('PUT', `/api/transactions/${id}`, payload),
  validate: (id: number, validated: boolean) =>
    request<Transaction>('PATCH', `/api/transactions/${id}/validate`, { validated }),
  remove: (id: number) => request<void>('DELETE', `/api/transactions/${id}`),
};

// Categorization rules
export interface CategorizationRule {
  id: number;
  user_id: number;
  pattern: string;
  subcategory_id: number;
  sort_order: number;
}

export const categorizationRulesApi = {
  list: () => request<CategorizationRule[]>('GET', '/api/categorization-rules'),
  match: (description: string) =>
    request<CategorizationRule | null>(
      'GET',
      `/api/categorization-rules/match?description=${encodeURIComponent(description)}`,
    ),
  create: (pattern: string, subcategoryId: number) =>
    request<CategorizationRule>('POST', '/api/categorization-rules', {
      pattern,
      subcategory_id: subcategoryId,
    }),
  update: (id: number, pattern: string, subcategoryId: number) =>
    request<CategorizationRule>('PUT', `/api/categorization-rules/${id}`, {
      pattern,
      subcategory_id: subcategoryId,
    }),
  remove: (id: number) => request<void>('DELETE', `/api/categorization-rules/${id}`),
  removeAll: () => request<{ deleted: number }>('DELETE', '/api/categorization-rules'),
  initFromHistory: () =>
    request<{ inserted: number }>('POST', '/api/categorization-rules/init-from-history'),
};

// Recherche globale
export const searchApi = {
  // Le serveur renvoie les montants en centimes ; on convertit ici en euros
  // pour rester cohérent avec le reste du client (cf. statsApi.forecast).
  search: async (q: string): Promise<SearchResponse> => {
    const raw = await request<SearchResponse>('GET', `/api/search?q=${encodeURIComponent(q)}`);
    return {
      ...raw,
      transactions: raw.transactions.map((t) => ({ ...t, amount: centsToEuros(t.amount) })),
      scheduled: raw.scheduled.map((s) => ({ ...s, amount: centsToEuros(s.amount) })),
    };
  },
};
