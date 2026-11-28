export type LogoSource = 'auto' | 'upload';

export interface Bank {
  id: number;
  name: string;
  logo: string | null;
  logo_source: LogoSource | null;
  login_url: string | null;
  sort_order: number;
  created_at: string;
}

export interface BankWithCount extends Bank {
  acc_count: number;
}
