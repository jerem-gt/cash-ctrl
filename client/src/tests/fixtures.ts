import type {
  Account,
  AccountBalanceHistoryResponse,
  AccountProfitability,
  AccountType,
  Bank,
  BrokerSummary,
  CachedStockTicker,
  Category,
  ForecastResponse,
  FrequentTransaction,
  ImportResult,
  InsuranceOperation,
  InsuranceSupportView,
  Loan,
  LoanInstallment,
  PaginatedTransactions,
  PaymentMethod,
  PendingReimbursement,
  Reimbursement,
  ReportData,
  ScheduledTransaction,
  SearchResponse,
  StockOperation,
  StockPosition,
  Subcategory,
  TaxYearData,
  Transaction,
  TrustedDeviceItem,
  UserItem,
  WealthEvolutionYear,
} from '@cashctrl/types';

import type { MeData } from '@/api/client';

// Profil par défaut renvoyé par /api/auth/me dans les tests
export const ME: MeData = {
  id: 1,
  username: 'test',
  email: null,
  isAdmin: false,
  totpEnabled: false,
};

export const TRUSTED_DEVICES: TrustedDeviceItem[] = [
  {
    id: 1,
    label: 'Firefox · Linux',
    createdAt: Date.UTC(2026, 9, 1, 12),
    lastUsedAt: Date.UTC(2026, 9, 20, 12),
    expiresAt: Date.UTC(2026, 10, 19, 12),
    current: true,
  },
  {
    id: 2,
    label: 'Safari · iOS',
    createdAt: Date.UTC(2026, 9, 2, 12),
    lastUsedAt: Date.UTC(2026, 9, 10, 12),
    expiresAt: Date.UTC(2026, 10, 1, 12),
    current: false,
  },
];

export const USERS: UserItem[] = [
  {
    id: 1,
    username: 'admin',
    email: 'admin@example.com',
    isAdmin: true,
    totpEnabled: false,
    createdAt: '2025-01-01T00:00:00',
    stats: { accountCount: 0, txCount: 0, lastTxDate: null },
  },
  {
    id: 2,
    username: 'alice',
    email: null,
    isAdmin: false,
    totpEnabled: true,
    createdAt: '2025-06-01T00:00:00',
    stats: { accountCount: 3, txCount: 47, lastTxDate: '2026-05-15' },
  },
];

export const TAX_YEARS: number[] = [2026, 2025, 2024];

export const TAX_YEAR_DATA_2025: TaxYearData = {
  year: 2025,
  params: {
    year: 2025,
    abattement_rate: 0.1,
    abattement_min: 509,
    abattement_max: 14555,
    pass: 46368,
    is_provisional: false,
    created_at: '2025-01-01',
  },
  brackets: [
    { id: 1, year: 2025, min_income: 0, max_income: 11600, rate: 0, created_at: '' },
    { id: 2, year: 2025, min_income: 11600, max_income: 29579, rate: 11, created_at: '' },
    { id: 3, year: 2025, min_income: 29579, max_income: 84577, rate: 30, created_at: '' },
    { id: 4, year: 2025, min_income: 84577, max_income: 181917, rate: 41, created_at: '' },
    { id: 5, year: 2025, min_income: 181917, max_income: null, rate: 45, created_at: '' },
  ],
};

export const TAX_YEAR_DATA_2026: TaxYearData = {
  year: 2026,
  params: {
    year: 2026,
    abattement_rate: 0.1,
    abattement_min: 520,
    abattement_max: 14875,
    pass: 47100,
    is_provisional: false,
    created_at: '2026-01-01',
  },
  brackets: [
    { id: 6, year: 2026, min_income: 0, max_income: 11855, rate: 0, created_at: '' },
    { id: 7, year: 2026, min_income: 11855, max_income: 30230, rate: 11, created_at: '' },
    { id: 8, year: 2026, min_income: 30230, max_income: 86438, rate: 30, created_at: '' },
    { id: 9, year: 2026, min_income: 86438, max_income: 185919, rate: 41, created_at: '' },
    { id: 10, year: 2026, min_income: 185919, max_income: null, rate: 45, created_at: '' },
  ],
};

export const ACCOUNTS: Account[] = [
  {
    id: 1,
    name: 'Compte test',
    bank_id: 1,
    bank: 'BNP',
    account_type_id: 1,
    type: 'Courant',
    envelope_type: null,
    availability: 'available',
    initial_balance: 0,
    opening_date: '2024-01-01',
    closed_at: null,
    favorite_order: null,
    balance: 1500,
    balance_stocks: 0,
    balance_insurance: 0,
    balance_all: 1500,
    capital_restant_du: null,
    capital_restant_du_all: null,
  },
  {
    id: 2,
    name: 'Livret A',
    bank: 'LCL',
    bank_id: 2,
    account_type_id: 1,
    type: 'Livret',
    envelope_type: null,
    availability: 'available',
    initial_balance: 0,
    opening_date: null,
    closed_at: null,
    favorite_order: null,
    balance: 500,
    balance_stocks: 0,
    balance_insurance: 0,
    balance_all: 0,
    capital_restant_du: null,
    capital_restant_du_all: null,
  },
  {
    id: 10,
    name: 'AV Suravenir',
    bank: 'Suravenir',
    bank_id: 3,
    account_type_id: 4,
    type: 'Assurance Vie',
    envelope_type: 'life_insurance',
    availability: 'available',
    initial_balance: 0,
    opening_date: '2024-01-01',
    closed_at: null,
    favorite_order: null,
    balance: -6073.55,
    balance_stocks: 0,
    balance_insurance: 6073.55,
    balance_all: -6073.55,
    capital_restant_du: null,
    capital_restant_du_all: null,
  },
];

export const INVESTMENT_ACCOUNT: Account = {
  id: 3,
  name: 'PEA',
  bank_id: 1,
  bank: 'BNP',
  account_type_id: 3,
  type: 'Bourse',
  envelope_type: 'investment',
  availability: 'available',
  initial_balance: 0,
  opening_date: '2024-01-01',
  closed_at: null,
  favorite_order: null,
  balance: 0,
  balance_stocks: 3000,
  balance_insurance: 0,
  balance_all: 3000,
  capital_restant_du: null,
  capital_restant_du_all: null,
};

export const INVESTMENT_ACCOUNT_2: Account = {
  id: 5,
  name: 'CTO',
  bank_id: 1,
  bank: 'BNP',
  account_type_id: 3,
  type: 'Bourse',
  envelope_type: 'investment',
  availability: 'available',
  initial_balance: 0,
  opening_date: '2024-01-01',
  closed_at: null,
  favorite_order: null,
  balance: 0,
  balance_stocks: 1500,
  balance_insurance: 0,
  balance_all: 1500,
  capital_restant_du: null,
  capital_restant_du_all: null,
};

export const STOCK_SEARCH_RESULTS = [
  { symbol: 'DCAM.PA', name: 'Décathlon SA', exchange: 'Paris', type: 'EQUITY' },
  { symbol: 'DCAM.DE', name: 'Decathlon', exchange: 'XETRA', type: 'EQUITY' },
];

export const CACHED_STOCK_TICKERS: CachedStockTicker[] = [
  {
    ticker: 'DCAM.PA',
    price: 15,
    currency: 'EUR',
    name: 'Décathlon SA',
    fetched_at: '2026-05-01T10:00:00',
    in_use: false,
    held_in: [],
    used_by_others: false,
    has_price_history: false,
  },
  {
    ticker: 'ORPHAN.PA',
    price: 42,
    currency: 'EUR',
    name: null,
    fetched_at: '2026-05-01 23:30:00',
    in_use: false,
    held_in: [],
    used_by_others: false,
    has_price_history: false,
  },
  {
    ticker: 'AIR.PA',
    price: 150,
    currency: 'EUR',
    name: 'Airbus SE',
    fetched_at: '2026-05-01T10:00:00',
    in_use: true,
    held_in: ['PEA Test'],
    used_by_others: true,
    has_price_history: true,
  },
];

export const ACCOUNT_TYPES: AccountType[] = [
  { id: 1, name: 'Courant', envelope_type: null, availability: 'available', acc_count: 1 },
  { id: 3, name: 'Bourse', envelope_type: 'investment', availability: 'available', acc_count: 1 },
  {
    id: 4,
    name: 'Assurance Vie',
    envelope_type: 'life_insurance',
    availability: 'available',
    acc_count: 0,
  },
];

export const INSURANCE_POSITIONS: InsuranceSupportView[] = [
  {
    id: 1,
    account_id: 10,
    name: 'Fonds Euro Sécurité',
    type: 'euro',
    ticker: null,
    value: 5000,
  },
  {
    id: 2,
    account_id: 10,
    name: 'Amundi MSCI World',
    type: 'uc',
    ticker: 'LU1681043599.SW',
    value: 1073.55,
  },
];

export const INSURANCE_OPERATIONS: InsuranceOperation[] = [
  {
    id: 1,
    account_id: 10,
    support_id: 1,
    support_name: 'Fonds Euro Sécurité',
    support_type: 'euro',
    transaction_id: 100,
    fees_transaction_id: null,
    social_fees_transaction_id: null,
    type: 'versement',
    amount: 5000,
    fees: 0,
    social_fees: 0,
    date: '2024-01-15',
    arbitrage_peer_id: null,
    created_at: '2024-01-15T10:00:00',
    from_scheduled: false,
  },
  {
    id: 2,
    account_id: 10,
    support_id: 1,
    support_name: 'Fonds Euro Sécurité',
    support_type: 'euro',
    transaction_id: 101,
    fees_transaction_id: null,
    social_fees_transaction_id: null,
    type: 'versement',
    amount: 200,
    fees: 0,
    social_fees: 0,
    date: '2024-02-01',
    arbitrage_peer_id: null,
    created_at: '2024-02-01T10:00:00',
    from_scheduled: true,
  },
];

export const STOCK_POSITIONS: StockPosition[] = [
  {
    id: 1,
    account_id: 3,
    ticker: 'DCAM.PA',
    quantity: 10,
    avg_price: 12,
    current_price: 15,
    currency: 'EUR',
    name: 'Décathlon',
    price_fetched_at: '2026-05-01T10:00:00',
    updated_at: '2026-05-01T10:00:00',
    created_at: '2026-04-01T10:00:00',
  },
];

export const STOCK_OPERATIONS: StockOperation[] = [
  {
    id: 1,
    account_id: 3,
    transaction_id: 20,
    fees_transaction_id: null,
    ticker: 'DCAM.PA',
    type: 'buy',
    quantity: 10,
    price_per_share: 12,
    fees: 1.5,
    date: '2026-04-01',
    transfer_peer_id: null,
    created_at: '2026-04-01T10:00:00',
  },
];

export const BANKS: Bank[] = [
  {
    id: 1,
    name: 'BNP',
    logo: 'image-qui-n-existe-pas.png',
    logo_source: 'upload',
    login_url: 'https://mabanque.bnpparibas.com/fr/connexion',
    sort_order: 0,
  },
];

export const CATEGORIES: Category[] = [
  {
    id: 1,
    name: 'Alimentation',
    icon: '🍴',
    subcategories: [{ id: 1, name: 'Supermarché' }],
  },
  {
    id: 2,
    name: 'Logement',
    icon: '🏠',
    subcategories: [{ id: 2, name: 'Loyer' }],
  },
];

export const SUBCATEGORIES: Subcategory[] = [
  {
    id: 1,
    name: 'Supermarché',
  },
];

export const PAYMENT_METHODS: PaymentMethod[] = [{ id: 1, name: 'CB', icon: '💳' }];

export const FREQUENT_TRANSACTIONS: FrequentTransaction[] = [
  {
    type: 'expense',
    description: 'Boulangerie',
    category_id: 1,
    subcategory_id: 1,
    payment_method_id: 1,
    count: 4,
    last_date: '2026-10-20',
  },
  {
    type: 'income',
    description: 'Remboursement',
    category_id: 2,
    subcategory_id: 2,
    payment_method_id: null,
    count: 2,
    last_date: '2026-10-10',
  },
];

export const STOCK_TX: Transaction = {
  id: 20,
  account_id: 3,
  type: 'expense',
  amount: 121.5,
  description: 'Achat 10 × DCAM.PA',
  category_id: 0,
  subcategory_id: null,
  category: '',
  subcategory: '',
  date: '2026-04-01',
  transfer_peer_id: null,
  scheduled_id: null,
  validated: 0,
  payment_method_id: null,
  payment_method: '',
  notes: null,
  reimbursement_status: null,
  loan_principal: null,
  stock_operation: STOCK_OPERATIONS[0],
};

export const TRANSACTIONS: PaginatedTransactions = {
  data: [
    {
      id: 10,
      account_id: 1,
      type: 'expense',
      amount: 24.5,
      description: 'Courses',
      category_id: 1,
      subcategory_id: 1,
      category: 'Alimentation',
      subcategory: 'Supermarché',
      date: '2026-04-20',
      transfer_peer_id: null,
      scheduled_id: null,
      validated: 1,
      payment_method_id: 1,
      payment_method: 'CB',
      notes: null,
      reimbursement_status: null,
      loan_principal: null,
    },
  ],
  total: 1,
  page: 1,
  totalPages: 1,
};

export const SCHEDULED: ScheduledTransaction[] = [
  {
    id: 1,
    account_id: 1,
    to_account_id: null,
    type: 'expense',
    amount: 800,
    description: 'Loyer',
    category_id: 1,
    subcategory_id: 1,
    category: 'Logement',
    subcategory: 'Loyer',
    payment_method_id: 1,
    payment_method: 'Virement',
    insurance_support_id: null,
    insurance_fees: 0,
    insurance_support_name: '',
    notes: null,
    recurrence_unit: 'month',
    recurrence_interval: 1,
    recurrence_day: 1,
    recurrence_month: null,
    weekend_handling: 'allow',
    start_date: '2024-01-01',
    end_date: null,
    active: 1,
    account_name: 'Compte courant',
    transaction_count: 3,
  },
];

export const REIMBURSEMENTS: Reimbursement[] = [
  {
    id: 20,
    amount: 45,
    transaction_amount: 90,
    description: 'Remboursement CPAM',
    date: '2026-04-22',
    subcategory: 'CPAM',
    category: 'Santé',
    payment_method: 'Virement',
  },
];

export const PENDING_REIMBURSEMENTS: PendingReimbursement[] = [
  {
    id: 10,
    amount: 150,
    description: 'Médecin',
    date: '2026-04-20',
    subcategory: 'Médecin',
    category: 'Santé',
    account_name: 'Compte test',
    total_reimbursed: 45,
  },
];

export const RECENT_REIMBURSEMENTS: PendingReimbursement[] = [
  {
    id: 11,
    amount: 80,
    description: 'Pharmacie',
    date: '2026-02-10',
    subcategory: 'Pharmacie',
    category: 'Santé',
    account_name: 'Compte test',
    total_reimbursed: 80,
  },
];

export const LOAN_ACCOUNT: Account = {
  id: 10,
  name: 'Prêt immobilier',
  bank_id: 1,
  bank: 'BNP',
  account_type_id: 5,
  type: 'Prêt',
  envelope_type: 'loan',
  availability: null,
  initial_balance: -12000,
  opening_date: '2024-01-01',
  closed_at: null,
  favorite_order: null,
  balance: -11200,
  balance_stocks: 0,
  balance_insurance: 0,
  balance_all: 0,
  capital_restant_du: 11200,
  capital_restant_du_all: 11200,
};

export const LOAN: Loan = {
  id: 1,
  account_id: 10,
  user_id: 1,
  principal_amount: 12000,
  interest_rate: 0.05,
  duration_months: 36,
  start_date: '2024-02-01',
  monthly_payment: 359.61,
  source_account_id: 1,
  deposit_account_id: 2,
  deposit_transaction_id: null,
  created_at: '2024-01-01T00:00:00',
};

export const LOAN_INSTALLMENTS: LoanInstallment[] = [
  {
    id: 101,
    loan_id: 1,
    installment_number: 1,
    due_date: '2024-02-01',
    total_amount: 359.61,
    principal_amount: 309.61,
    interest_amount: 50,
    transaction_id: null,
    transaction_validated: null,
  },
  {
    id: 102,
    loan_id: 1,
    installment_number: 2,
    due_date: '2024-03-01',
    total_amount: 359.61,
    principal_amount: 310.9,
    interest_amount: 48.71,
    transaction_id: 30,
    transaction_validated: 1,
  },
  {
    id: 103,
    loan_id: 1,
    installment_number: 3,
    due_date: '2024-04-01',
    total_amount: 359.61,
    principal_amount: 312.19,
    interest_amount: 47.42,
    transaction_id: 31,
    transaction_validated: 0,
  },
];

export const IMPORT_RESULT: ImportResult = {
  transactions: 3,
  transfers: 4,
};

export const PROFITABILITY_DATA: AccountProfitability[] = [
  {
    account_id: 3,
    account_name: 'PEA',
    envelope_type: 'investment',
    account_type: 'Bourse',
    opening_date: '2022-01-01',
    capital_investi: 10000,
    capital_retire: 0,
    valeur_actuelle: 13500,
    plus_value_absolue: 3500,
    rendement_total_pct: 35,
    rendement_annualise_pct: 10.67,
    yearly_returns: [
      {
        year: '2022',
        start_value: 0,
        end_value: 10350,
        net_flows: 10000,
        gain: 350,
        return_pct: null,
        is_ytd: false,
      },
      {
        year: '2023',
        start_value: 10350,
        end_value: 12500,
        net_flows: 0,
        gain: 2150,
        return_pct: 20.77,
        is_ytd: false,
      },
      {
        year: '2026',
        start_value: 12500,
        end_value: 13500,
        net_flows: 0,
        gain: 1000,
        return_pct: 8.0,
        is_ytd: true,
      },
    ],
  },
  {
    account_id: 4,
    account_name: 'Assurance Vie',
    envelope_type: 'life_insurance',
    account_type: 'Assurance Vie',
    opening_date: '2021-06-01',
    capital_investi: 50000,
    capital_retire: 0,
    valeur_actuelle: 54200,
    plus_value_absolue: 4200,
    rendement_total_pct: 8.4,
    rendement_annualise_pct: 2.09,
    yearly_returns: [],
  },
  {
    account_id: 5,
    account_name: 'Livret A',
    envelope_type: 'savings',
    account_type: 'Épargne',
    opening_date: '2020-01-01',
    capital_investi: 3000,
    capital_retire: 0,
    valeur_actuelle: 3180,
    plus_value_absolue: 180,
    rendement_total_pct: 6,
    rendement_annualise_pct: 1.17,
    yearly_returns: [],
  },
];

// Format « fil » (centimes) tel que renvoyé par GET /api/stats/forecast ;
// statsApi.forecast() convertit ensuite en euros pour le reste du client.
export const FORECAST_RESPONSE: ForecastResponse = {
  horizon: 90,
  accounts: [
    {
      account_id: 1,
      account_name: 'Compte test',
      bank_id: 1,
      current_balance: 150000,
      points: [
        { date: '2026-07-07', balance: 150000 },
        { date: '2026-07-08', balance: 150000 },
        { date: '2026-08-15', balance: -20000 },
      ],
      goes_negative_on: '2026-08-15',
    },
    {
      account_id: 2,
      account_name: 'Livret A',
      bank_id: 2,
      current_balance: 50000,
      points: [
        { date: '2026-07-07', balance: 50000 },
        { date: '2026-07-08', balance: 55000 },
      ],
      goes_negative_on: null,
    },
  ],
};

// Format « fil » (centimes) tel que renvoyé par GET /api/stats/accounts/:id/balance-history ;
// statsApi.accountBalanceHistory() convertit ensuite en euros pour le reste du client.
export const ACCOUNT_BALANCE_HISTORY: AccountBalanceHistoryResponse = {
  account_id: 1,
  days: 90,
  points: [
    { date: '2026-06-07', balance: 100000 },
    { date: '2026-06-20', balance: 130000 },
    { date: '2026-07-07', balance: 150000 },
  ],
};

export const REPORT_YEARS: number[] = [2026, 2025, 2024];

const wealthYear = (
  year: number,
  start: number,
  pea: number,
  per: number,
): WealthEvolutionYear => ({
  year,
  is_ytd: false,
  start,
  end: start + 20_000 + 500 - 12_000 + pea + per,
  income: 20_000,
  expense: 12_000,
  interest: 500,
  investment: [{ account_id: 3, account_name: 'PEA', gain: pea }],
  insurance: [{ account_id: 4, account_name: 'Mon PER', gain: per }],
  loans: 0,
  other: 0,
});

// Années relatives : la page s'ouvre sur l'année en cours
const THIS_YEAR = new Date().getFullYear();
export const WEALTH_EVOLUTION: WealthEvolutionYear[] = [
  wealthYear(THIS_YEAR - 2, 100_000, 1_000, 200),
  wealthYear(THIS_YEAR - 1, 109_700, -700, 300),
  wealthYear(THIS_YEAR, 117_800, 2_000, 400),
];

export const REPORT_DATA: ReportData = {
  income_total: 3000,
  expense_total: 1200,
  monthly: Array.from({ length: 12 }, (_, i) => ({
    month: `2026-${String(i + 1).padStart(2, '0')}`,
    income: i === 0 ? 3000 : 0,
    expense: i === 0 ? 1200 : 0,
  })),
  expense_by_category: [
    { category_id: 3, category: 'Alimentation', amount: 700 },
    { category_id: 4, category: 'Transport', amount: 500 },
  ],
  income_by_category: [{ category_id: 5, category: 'Revenus du travail', amount: 3000 }],
};

export const BROKER_SUMMARY: BrokerSummary = {
  from: '2025-12-01',
  to: '2026-11-30',
  months: 12,
  income: [
    {
      subcategory_id: 2,
      subcategory: 'Salaire',
      category_id: 5,
      category: 'Revenus du travail',
      total: 36000,
    },
    {
      subcategory_id: 7,
      subcategory: 'Intérêts',
      category_id: 8,
      category: 'Revenus financiers',
      total: 120,
    },
  ],
  expense: [
    {
      subcategory_id: 5,
      subcategory: 'Loyer',
      category_id: 1,
      category: 'Logement',
      total: 12000,
    },
    {
      subcategory_id: 3,
      subcategory: 'Supermarché',
      category_id: 2,
      category: 'Alimentation',
      total: 6000,
    },
  ],
  income_history: [],
  loan_payments: 3000,
  loans: [
    {
      account_id: 20,
      name: 'Prêt auto',
      bank: 'BNP',
      interest_rate: 0.035,
      monthly_payment: 250,
      remaining_principal: 5000,
      end_date: '2028-06-05',
    },
  ],
};

// Format « fil » (centimes) tel que renvoyé par GET /api/search ;
// searchApi.search() convertit ensuite les montants en euros.
export const SEARCH_RESPONSE: SearchResponse = {
  accounts: [
    { id: 1, name: 'Compte Café', bank: 'DefaultBank', closed_at: null, envelope_type: null },
  ],
  transactions: [
    {
      id: 10,
      description: 'Café du matin',
      date: '2026-04-20',
      amount: 2450,
      type: 'expense',
      account_id: 1,
    },
  ],
  scheduled: [{ id: 1, description: 'Abonnement café', amount: 900, type: 'expense', active: 1 }],
  stocks: [{ id: 1, ticker: 'CAFE', account_id: 1 }],
};
