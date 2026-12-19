import type { Availability } from '@cashctrl/types';

export interface AccountType {
  id: number;
  name: string;
  envelope_type: string | null;
  availability: Availability | null;
  created_at: string;
}

export interface AccountTypeWithCount extends AccountType {
  acc_count: number;
}
