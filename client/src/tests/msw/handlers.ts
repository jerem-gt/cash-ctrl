import { http, HttpResponse } from 'msw';

import {
  ACCOUNT_BALANCE_HISTORY,
  ACCOUNT_TYPES,
  ACCOUNTS,
  BANKS,
  BROKER_SUMMARY,
  CACHED_STOCK_TICKERS,
  CATEGORIES,
  FORECAST_RESPONSE,
  IMPORT_RESULT,
  INSURANCE_OPERATIONS,
  INSURANCE_POSITIONS,
  LOAN,
  LOAN_INSTALLMENTS,
  ME,
  PAYMENT_METHODS,
  PENDING_REIMBURSEMENTS,
  PROFITABILITY_DATA,
  RECENT_REIMBURSEMENTS,
  REIMBURSEMENTS,
  REPORT_DATA,
  REPORT_YEARS,
  SCHEDULED,
  SEARCH_RESPONSE,
  STOCK_OPERATIONS,
  STOCK_POSITIONS,
  STOCK_SEARCH_RESULTS,
  SUBCATEGORIES,
  TAX_YEAR_DATA_2025,
  TAX_YEAR_DATA_2026,
  TAX_YEARS,
  TRANSACTIONS,
  TRUSTED_DEVICES,
  USERS,
  WEALTH_EVOLUTION,
} from '../fixtures';

export const handlers = [
  // Auth
  http.get('/api/auth/me', () => HttpResponse.json(ME)),
  http.post('/api/auth/login', () => HttpResponse.json(ME)),
  http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/auth/change-password', () => new HttpResponse(null, { status: 204 })),
  http.get('/api/auth/setup', () => HttpResponse.json({ required: false })),
  http.post('/api/auth/setup', () =>
    HttpResponse.json({ ...ME, username: 'owner', isAdmin: true }),
  ),
  http.patch('/api/auth/profile', async ({ request }) => {
    const body = (await request.json()) as { username?: string; email?: string | null };
    return HttpResponse.json({
      ...ME,
      username: body.username ?? ME.username,
      email: body.email === undefined ? ME.email : body.email,
    });
  }),
  http.post('/api/auth/password/forgot', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/auth/password/reset', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/auth/test-email', () => new HttpResponse(null, { status: 204 })),
  // Categorization rules — before parametric auth routes to avoid masking
  http.get('/api/categorization-rules/match', () => HttpResponse.json(null)),
  http.post('/api/categorization-rules/init-from-history', () =>
    HttpResponse.json({ inserted: 0 }, { status: 201 }),
  ),
  http.get('/api/categorization-rules', () => HttpResponse.json([])),
  http.post('/api/categorization-rules', () =>
    HttpResponse.json(
      { id: 1, user_id: 1, pattern: '%leclerc%', subcategory_id: 1, sort_order: 0 },
      { status: 201 },
    ),
  ),
  http.put('/api/categorization-rules/:id', () =>
    HttpResponse.json({
      id: 1,
      user_id: 1,
      pattern: '%carrefour%',
      subcategory_id: 1,
      sort_order: 0,
    }),
  ),
  http.delete('/api/categorization-rules', () => HttpResponse.json({ deleted: 0 })),
  http.delete('/api/categorization-rules/:id', () => new HttpResponse(null, { status: 204 })),

  http.post('/api/auth/2fa/setup', () =>
    HttpResponse.json({
      uri: 'otpauth://totp/CashCtrl:test?secret=BASE32SECRET&issuer=CashCtrl',
      secret: 'BASE32SECRET',
    }),
  ),
  http.post('/api/auth/2fa/enable', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/auth/2fa/disable', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/auth/2fa/verify', () => HttpResponse.json({ ...ME, totpEnabled: true })),
  http.get('/api/auth/devices', () => HttpResponse.json({ items: TRUSTED_DEVICES })),
  http.delete('/api/auth/devices', () => new HttpResponse(null, { status: 204 })),
  http.delete('/api/auth/devices/:id', () => new HttpResponse(null, { status: 204 })),

  // Users (admin)
  http.get('/api/users', () => HttpResponse.json({ items: USERS })),
  http.post('/api/users', () =>
    HttpResponse.json(
      {
        ...USERS[1],
        id: 99,
        username: 'newuser',
        email: null,
        totp_enabled: 0,
        created_at: '2026-01-01',
      },
      { status: 201 },
    ),
  ),
  // Littéral avant le paramétrique /api/users/:id
  http.delete('/api/users/:id/2fa', () => new HttpResponse(null, { status: 204 })),
  http.patch('/api/users/:id', () => HttpResponse.json({ ...USERS[1], username: 'updated' })),
  http.delete('/api/users/:id', () => new HttpResponse(null, { status: 204 })),

  // Version
  http.get('/api/version', () => HttpResponse.json({ version: 'development' })),

  // Accounts
  http.get('/api/accounts', () => HttpResponse.json(ACCOUNTS)),
  http.post('/api/accounts', () => HttpResponse.json({ ...ACCOUNTS[0], id: 99, name: 'Nouveau' })),
  http.get('/api/accounts/:id/frequent-transactions', () => HttpResponse.json([])),
  http.put('/api/accounts/favorites/reorder', () => new HttpResponse(null, { status: 204 })),
  http.put('/api/accounts/:id/favorite', async ({ request, params }) => {
    const { favorite } = (await request.json()) as { favorite: boolean };
    const base = ACCOUNTS.find((a) => a.id === Number(params.id)) ?? ACCOUNTS[0];
    return HttpResponse.json({ ...base, favorite_order: favorite ? 0 : null });
  }),
  http.put('/api/accounts/:id', () => HttpResponse.json(ACCOUNTS[0])),
  http.delete('/api/accounts/:id', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/accounts/:id/close', () =>
    HttpResponse.json({ ...ACCOUNTS[0], closed_at: '2025-01-01' }),
  ),
  http.post('/api/accounts/:id/reopen', () =>
    HttpResponse.json({ ...ACCOUNTS[0], closed_at: null }),
  ),

  // Account types
  http.get('/api/account-types', () => HttpResponse.json(ACCOUNT_TYPES)),
  http.post('/api/account-types', () => HttpResponse.json({ id: 99, name: 'Nouveau type' })),
  http.put('/api/account-types/:id', () => HttpResponse.json(ACCOUNT_TYPES[0])),
  http.delete('/api/account-types/:id', () => new HttpResponse(null, { status: 204 })),

  // Banks
  http.get('/api/banks', () => HttpResponse.json(BANKS)),
  http.post('/api/banks', () =>
    HttpResponse.json({
      id: 99,
      name: 'Nouvelle banque',
      logo: null,
      logo_source: null,
      login_url: null,
      sort_order: 1,
    }),
  ),
  http.put('/api/banks/reorder', () => new HttpResponse(null, { status: 204 })),
  http.get('/api/banks/:id/logo/remote', () =>
    HttpResponse.json({ logo: 'data:image/png;base64,AAAA', same: false }),
  ),
  http.post('/api/banks/:id/logo/remote', () =>
    HttpResponse.json({ ...BANKS[0], logo: '/logos/auto-1-2.png', logo_source: 'auto' }),
  ),
  http.put('/api/banks/:id', () => HttpResponse.json(BANKS[0])),
  http.delete('/api/banks/:id', () => new HttpResponse(null, { status: 204 })),

  // Categories
  http.get('/api/categories', () => HttpResponse.json(CATEGORIES)),
  http.post('/api/categories', () => HttpResponse.json({ id: 99, name: 'Nouvelle cat' })),
  http.put('/api/categories/:id', () => HttpResponse.json(CATEGORIES[0])),
  http.delete('/api/categories/:id', () => new HttpResponse(null, { status: 204 })),

  // Subcategories
  http.post('/api/subcategories', () =>
    HttpResponse.json({ id: 99, name: 'Nouvelle subcat', category_id: 99 }),
  ),
  http.put('/api/subcategories/:id', () => HttpResponse.json(SUBCATEGORIES[0])),
  http.delete('/api/subcategories/:id', () => new HttpResponse(null, { status: 204 })),

  // Payment methods
  http.get('/api/payment-methods', () => HttpResponse.json(PAYMENT_METHODS)),
  http.post('/api/payment-methods', () =>
    HttpResponse.json({ id: 99, name: 'Nouveau PM', icon: '💰' }),
  ),
  http.put('/api/payment-methods/:id', () => HttpResponse.json(PAYMENT_METHODS[0])),
  http.delete('/api/payment-methods/:id', () => new HttpResponse(null, { status: 204 })),

  // Transactions
  http.get('/api/transactions', () => HttpResponse.json(TRANSACTIONS)),
  http.post('/api/transactions', () => HttpResponse.json(TRANSACTIONS.data[0])),
  http.put('/api/transactions/:id', () => HttpResponse.json(TRANSACTIONS.data[0])),
  http.patch('/api/transactions/:id/validate', () =>
    HttpResponse.json({ ...TRANSACTIONS.data[0], validated: 1 }),
  ),
  http.delete('/api/transactions/:id', () => new HttpResponse(null, { status: 204 })),

  // Transfers
  http.post('/api/transfers', () =>
    HttpResponse.json({ expense: TRANSACTIONS.data[0], income: TRANSACTIONS.data[0] }),
  ),
  http.put('/api/transfers/:id', () => HttpResponse.json(TRANSACTIONS.data[0])),
  http.delete('/api/transfers/:id', () => new HttpResponse(null, { status: 204 })),

  // Scheduled
  http.get('/api/scheduled', () => HttpResponse.json(SCHEDULED)),
  http.post('/api/scheduled', () => HttpResponse.json({ ...SCHEDULED[0], id: 99 })),
  http.put('/api/scheduled/:id', () => HttpResponse.json(SCHEDULED[0])),
  http.delete('/api/scheduled/:id', () => new HttpResponse(null, { status: 204 })),

  // Settings
  http.patch('/api/settings/system-refs', () =>
    HttpResponse.json({
      lead_days: 3,
      backup_enabled: false,
      backup_frequency_h: 24,
      backup_max_files: 7,
      backup_last_at: null,
      financial_income_category_id: 1,
      transfer_subcategory_id: null,
      transfer_payment_method_id: null,
      bank_fees_subcategory_id: null,
      social_fees_subcategory_id: null,
      prelevement_payment_method_id: null,
      interest_subcategory_id: null,
      wire_payment_method_id: null,
    }),
  ),
  http.get('/api/settings', () =>
    HttpResponse.json({
      lead_days: 3,
      backup_enabled: false,
      backup_frequency_h: 24,
      backup_max_files: 7,
      backup_last_at: null,
      financial_income_category_id: null,
      transfer_subcategory_id: null,
      transfer_payment_method_id: null,
      bank_fees_subcategory_id: null,
      social_fees_subcategory_id: null,
      prelevement_payment_method_id: null,
      interest_subcategory_id: null,
      wire_payment_method_id: null,
    }),
  ),
  http.put('/api/settings', () =>
    HttpResponse.json({
      lead_days: 30,
      backup_enabled: false,
      backup_frequency_h: 24,
      backup_max_files: 7,
      backup_last_at: null,
      financial_income_category_id: null,
      transfer_subcategory_id: null,
      transfer_payment_method_id: null,
      bank_fees_subcategory_id: null,
      social_fees_subcategory_id: null,
      prelevement_payment_method_id: null,
      interest_subcategory_id: null,
      wire_payment_method_id: null,
    }),
  ),

  // Backup
  http.get('/api/backup/list', () =>
    HttpResponse.json([
      {
        filename: 'cashctrl-backup-2026-05-14T10-00-00.json',
        size: 1024,
        created_at: '2026-05-14T10:00:00Z',
      },
    ]),
  ),
  http.post('/api/backup/run', () =>
    HttpResponse.json(
      { skipped: false, filename: 'cashctrl-backup-2026-05-14T10-30-00-000.json' },
      { status: 201 },
    ),
  ),

  // Reimbursements
  http.get('/api/reimbursements/pending', () => HttpResponse.json(PENDING_REIMBURSEMENTS)),
  http.get('/api/reimbursements/recent', () => HttpResponse.json(RECENT_REIMBURSEMENTS)),
  http.get('/api/reimbursements/:transactionId', () => HttpResponse.json(REIMBURSEMENTS)),
  http.post('/api/reimbursements/:transactionId', () =>
    HttpResponse.json(REIMBURSEMENTS, { status: 201 }),
  ),
  http.patch('/api/reimbursements/:transactionId/status', () =>
    HttpResponse.json({ ...TRANSACTIONS.data[0], reimbursement_status: 'en_attente' }),
  ),
  http.patch('/api/reimbursements/:transactionId/:linkedId', () =>
    HttpResponse.json(REIMBURSEMENTS),
  ),
  http.delete(
    '/api/reimbursements/:transactionId/:linkedId',
    () => new HttpResponse(null, { status: 204 }),
  ),

  // Import
  http.post('/api/import/structured', () => HttpResponse.json(IMPORT_RESULT, { status: 201 })),
  http.post('/api/import/json-full', () =>
    HttpResponse.json(
      { accounts: 1, transactions: 5, transfers: 2, scheduled: 0, stockOperations: 0, loans: 0 },
      { status: 201 },
    ),
  ),

  // Export
  http.get(
    '/api/export/json-full',
    () => new HttpResponse(new Blob(['{}'], { type: 'application/json' })),
  ),

  // Loans (specific patterns before generic /:loanId)
  http.get('/api/loans/account/:accountId', () => HttpResponse.json(LOAN)),
  http.get('/api/loans/:loanId/installments', () => HttpResponse.json(LOAN_INSTALLMENTS)),
  http.post('/api/loans', () => HttpResponse.json(LOAN, { status: 201 })),
  http.patch('/api/loans/:loanId/installments/:installmentId', () =>
    HttpResponse.json(LOAN_INSTALLMENTS[0]),
  ),
  http.patch('/api/loans/:loanId', () => HttpResponse.json(LOAN)),

  // Insurance
  http.get('/api/insurance/:accountId/supports', () => HttpResponse.json([])),
  http.post('/api/insurance/:accountId/supports', () =>
    HttpResponse.json(
      {
        id: 99,
        account_id: 10,
        name: 'Nouveau support',
        type: 'euro',
        ticker: null,
        created_at: '2024-01-01',
      },
      { status: 201 },
    ),
  ),
  http.delete(
    '/api/insurance/:accountId/supports/:supportId',
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.put('/api/insurance/:accountId/operations/:operationId', () =>
    HttpResponse.json({ ...INSURANCE_OPERATIONS[0], amount: 2000 }),
  ),
  http.delete(
    '/api/insurance/:accountId/operations/:operationId',
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.get('/api/insurance/:accountId/positions', () => HttpResponse.json(INSURANCE_POSITIONS)),
  http.get('/api/insurance/:accountId/operations', () => HttpResponse.json(INSURANCE_OPERATIONS)),
  http.post('/api/insurance/:accountId/versement', () =>
    HttpResponse.json({ operation: INSURANCE_OPERATIONS[0], transaction_id: 101 }, { status: 201 }),
  ),
  http.post('/api/insurance/:accountId/rachat', () =>
    HttpResponse.json(
      { operation: { ...INSURANCE_OPERATIONS[0], type: 'rachat' }, transaction_id: 102 },
      { status: 201 },
    ),
  ),
  http.post('/api/insurance/:accountId/arbitrage', () =>
    HttpResponse.json(
      {
        outOperation: { ...INSURANCE_OPERATIONS[0], type: 'arbitrage_out' },
        inOperation: { ...INSURANCE_OPERATIONS[0], id: 2, type: 'arbitrage_in' },
      },
      { status: 201 },
    ),
  ),
  http.post('/api/insurance/:accountId/interets', () =>
    HttpResponse.json(
      { operation: { ...INSURANCE_OPERATIONS[0], type: 'interets' }, transaction_id: 103 },
      { status: 201 },
    ),
  ),
  http.post('/api/insurance/:accountId/revalorisation', () =>
    HttpResponse.json(
      { operation: { ...INSURANCE_OPERATIONS[0], type: 'revalorisation', amount: 150 } },
      { status: 201 },
    ),
  ),

  // Tax
  http.get('/api/tax/years', () => HttpResponse.json(TAX_YEARS)),
  http.get('/api/tax/:year', ({ params }) => {
    if (String(params.year) === '2026') return HttpResponse.json(TAX_YEAR_DATA_2026);
    if (String(params.year) === '2025') return HttpResponse.json(TAX_YEAR_DATA_2025);
    return HttpResponse.json({ error: 'Barème introuvable' }, { status: 404 });
  }),

  // Stats
  http.get('/api/stats', () =>
    HttpResponse.json({
      month_income: 0,
      month_expense: 0,
      monthly: [],
      expenses_by_category: [],
      recent: [],
      to_validate: [],
      upcoming: [],
    }),
  ),
  http.get('/api/stats/balance-history', () => HttpResponse.json({ account_types: [], data: [] })),
  http.get('/api/stats/profitability', () => HttpResponse.json(PROFITABILITY_DATA)),
  http.get('/api/stats/wealth-evolution', () => HttpResponse.json(WEALTH_EVOLUTION)),
  http.get('/api/stats/report-years', () => HttpResponse.json(REPORT_YEARS)),
  http.get('/api/stats/report', () => HttpResponse.json(REPORT_DATA)),
  http.get('/api/stats/broker-summary', () => HttpResponse.json(BROKER_SUMMARY)),
  http.get('/api/stats/forecast', ({ request }) => {
    const accountIdParam = new URL(request.url).searchParams.get('account_id');
    if (accountIdParam === null) return HttpResponse.json(FORECAST_RESPONSE);
    const accountId = Number(accountIdParam);
    return HttpResponse.json({
      ...FORECAST_RESPONSE,
      accounts: FORECAST_RESPONSE.accounts.filter((a) => a.account_id === accountId),
    });
  }),
  http.get('/api/stats/accounts/:accountId/balance-history', () =>
    HttpResponse.json(ACCOUNT_BALANCE_HISTORY),
  ),

  // Stocks
  http.get('/api/stocks/:accountId/positions', () => HttpResponse.json(STOCK_POSITIONS)),
  http.get('/api/stocks/:accountId/operations', () => HttpResponse.json(STOCK_OPERATIONS)),
  http.post('/api/stocks/:accountId/buy', () =>
    HttpResponse.json({ operation: STOCK_OPERATIONS[0], transaction_id: 20 }, { status: 201 }),
  ),
  http.post('/api/stocks/:accountId/sell', () =>
    HttpResponse.json(
      { operation: { ...STOCK_OPERATIONS[0], type: 'sell' }, transaction_id: 21 },
      { status: 201 },
    ),
  ),
  http.put('/api/stocks/:accountId/operations/:operationId', () =>
    HttpResponse.json(STOCK_OPERATIONS[0]),
  ),
  http.get('/api/stocks/price/:ticker', () =>
    HttpResponse.json({
      ticker: 'DCAM.PA',
      price: 15,
      currency: 'EUR',
      fetched_at: '2026-05-01T10:00:00',
    }),
  ),
  http.get('/api/stocks/tickers', () => HttpResponse.json(CACHED_STOCK_TICKERS)),
  http.delete('/api/stocks/tickers/:ticker', () => new HttpResponse(null, { status: 204 })),
  http.put('/api/stocks/tickers/:ticker', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/stocks/prices/refresh', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/stocks/:accountId/transfer', () =>
    HttpResponse.json(
      {
        outOperation: { ...STOCK_OPERATIONS[0], type: 'transfer_out' },
        inOperation: { ...STOCK_OPERATIONS[0], id: 2, account_id: 5, type: 'transfer_in' },
      },
      { status: 201 },
    ),
  ),
  http.get('/api/stocks/search', () => HttpResponse.json(STOCK_SEARCH_RESULTS)),

  // Recherche globale
  http.get('/api/search', () => HttpResponse.json(SEARCH_RESPONSE)),
];
