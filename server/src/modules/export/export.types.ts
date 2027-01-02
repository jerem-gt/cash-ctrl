import type { Availability, PrepaymentMode } from '@cashctrl/types';

export interface FullExportAccountType {
  id: number;
  name: string;
  envelope_type: string | null;
  availability: Availability | null;
}

export interface FullExportBank {
  id: number;
  name: string;
  logo: string | null;
  logo_source?: 'auto' | 'upload' | null;
  login_url: string | null;
}

export interface FullExportAccount {
  id: number;
  name: string;
  bank_id: number | null;
  account_type_id: number;
  initial_balance: number;
  opening_date: string | null;
  closed_at: string | null;
  favorite_order: number | null;
}

export interface FullExportSubcategory {
  id: number;
  name: string;
}

export interface FullExportCategory {
  id: number;
  name: string;
  icon: string;
  subcategories: FullExportSubcategory[];
}

export interface FullExportPaymentMethod {
  id: number;
  name: string;
  icon: string;
}

export interface FullExportSplit {
  subcategory_id: number;
  amount: number;
}

export interface FullExportTransaction {
  id: number;
  account_id: number;
  type: 'income' | 'expense';
  amount: number;
  description: string;
  subcategory_id: number | null;
  payment_method_id: number | null;
  date: string;
  validated: number;
  notes: string | null;
  transfer_peer_id: number | null;
  reimbursement_status: 'en_attente' | 'rembourse' | null;
  scheduled_id: number | null;
  splits: FullExportSplit[];
}

export interface FullExportScheduled {
  id: number;
  account_id: number;
  type: 'income' | 'expense';
  amount: number;
  description: string;
  subcategory_id: number | null;
  payment_method_id: number | null;
  notes: string | null;
  recurrence_unit: string;
  recurrence_interval: number;
  recurrence_day: number | null;
  recurrence_month: number | null;
  to_account_id: number | null;
  weekend_handling: string;
  start_date: string;
  end_date: string | null;
  active: number;
  last_generated_until: string | null;
}

export interface FullExportStockPosition {
  account_id: number;
  ticker: string;
  quantity: number;
  avg_price: number;
}

export interface FullExportStockOperation {
  id: number;
  account_id: number;
  transaction_id: number | null;
  fees_transaction_id: number | null;
  ticker: string;
  type: 'buy' | 'sell' | 'transfer_in' | 'transfer_out';
  quantity: number;
  price_per_share: number;
  fees: number;
  date: string;
}

export interface FullExportLoanInstallment {
  installment_number: number;
  due_date: string;
  total_amount: number;
  principal_amount: number;
  interest_amount: number;
  transaction_id: number | null;
  /** Absent des exports d'avant la répartition des intérêts par mensualité. */
  interest_transaction_id?: number | null;
}

export interface FullExportLoanPrepayment {
  date: string;
  amount: number;
  mode: PrepaymentMode;
  is_full: number;
  transaction_id: number | null;
  fees_transaction_id: number | null;
  interest_transaction_id: number | null;
  previous_monthly_payment: number;
  replaced_installments: string;
}

export interface FullExportLoan {
  id: number;
  account_id: number;
  principal_amount: number;
  interest_rate: number;
  duration_months: number;
  start_date: string;
  monthly_payment: number;
  source_account_id: number;
  deposit_account_id: number;
  deposit_transaction_id: number | null;
  installments: FullExportLoanInstallment[];
  prepayments?: FullExportLoanPrepayment[];
}

export interface FullExportInsuranceSupport {
  id: number;
  account_id: number;
  name: string;
  type: string;
  ticker: string | null;
}

export interface FullExportInsuranceOperation {
  id: number;
  account_id: number;
  support_id: number;
  transaction_id: number | null;
  fees_transaction_id: number | null;
  social_fees_transaction_id: number | null;
  type: string;
  amount: number;
  fees: number;
  social_fees: number;
  date: string;
  arbitrage_peer_id: number | null;
}

export interface FullExport {
  version: '1.0';
  exported_at: string;
  amounts_in_cents: true;
  account_types: FullExportAccountType[];
  banks: FullExportBank[];
  accounts: FullExportAccount[];
  categories: FullExportCategory[];
  payment_methods: FullExportPaymentMethod[];
  transactions: FullExportTransaction[];
  scheduled_transactions: FullExportScheduled[];
  stock_positions: FullExportStockPosition[];
  stock_operations: FullExportStockOperation[];
  loans: FullExportLoan[];
  insurance_supports: FullExportInsuranceSupport[];
  insurance_operations: FullExportInsuranceOperation[];
}
