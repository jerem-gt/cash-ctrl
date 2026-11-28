import type { Account } from '@cashctrl/types';
import { ArrowLeftRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { FormGroup } from '@/components/ui';
import { AccountSelect } from '@/features/accounts/components/AccountSelect';
import { type TxCoreState } from '@/features/transactions/components/TxCoreFields';
import { buildSwapPatch } from '@/features/transactions/lib/txForm';

interface Props {
  value: Pick<TxCoreState, 'account_id' | 'to_account_id' | 'description'>;
  onChange: (patch: Partial<TxCoreState>) => void;
  accounts: Account[];
  logoMap: Record<string, string | null>;
  /** Le côté dont la valeur correspond à ce compte est affiché en lecture seule. */
  lockedAccountId?: number;
  fieldErrors?: Set<string>;
  onSourceChange?: (v: string) => void;
  onDestChange?: (v: string) => void;
  className?: string;
}

export function TransferAccountsRow({
  value,
  onChange,
  accounts,
  logoMap,
  lockedAccountId,
  fieldErrors,
  onSourceChange,
  onDestChange,
  className,
}: Readonly<Props>) {
  const { t } = useTranslation('transactions');
  const locked = lockedAccountId == null ? null : String(lockedAccountId);

  const handleSwap = () => onChange(buildSwapPatch(value, accounts));

  return (
    <div
      className={`grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-end ${className ?? ''}`}
    >
      <FormGroup label={t('tx_core.account_source')} minWidthClass="min-w-0">
        <AccountSelect
          id="source-account-select"
          value={value.account_id}
          onChange={onSourceChange ?? ((v) => onChange({ account_id: v }))}
          accounts={accounts.filter((a) => String(a.id) !== value.to_account_id)}
          logoMap={logoMap}
          placeholder={t('tx_core.choose')}
          disabled={locked !== null && value.account_id === locked}
          error={fieldErrors?.has('account_id')}
        />
      </FormGroup>
      <button
        type="button"
        onClick={handleSwap}
        aria-label={t('tx_core.swap_accounts')}
        title={t('tx_core.swap_accounts')}
        className="h-9 w-9 justify-self-center flex items-center justify-center rounded-lg border border-line text-content-subtle hover:text-brand-500 hover:bg-surface-muted transition-colors"
      >
        <ArrowLeftRight size={16} className="rotate-90 sm:rotate-0" />
      </button>
      <FormGroup label={t('tx_core.account_dest')} minWidthClass="min-w-0">
        <AccountSelect
          id="dest-account-select"
          value={value.to_account_id}
          onChange={onDestChange ?? ((v) => onChange({ to_account_id: v }))}
          accounts={accounts.filter((a) => String(a.id) !== value.account_id)}
          logoMap={logoMap}
          placeholder={t('tx_core.choose')}
          disabled={locked !== null && value.to_account_id === locked}
          error={fieldErrors?.has('to_account_id')}
        />
      </FormGroup>
    </div>
  );
}
