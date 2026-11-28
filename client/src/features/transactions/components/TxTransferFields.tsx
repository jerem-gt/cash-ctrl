import type { Account } from '@cashctrl/types';
import { useTranslation } from 'react-i18next';

import { DecimalInput, FormGroup, Input } from '@/components/ui';
import { TransferAccountsRow } from '@/features/transactions/components/TransferAccountsRow';
import { type TxCoreState } from '@/features/transactions/components/TxCoreFields';

interface Props {
  core: TxCoreState;
  onPatch: (patch: Partial<TxCoreState>) => void;
  accounts: Account[];
  logoMap: Record<string, string | null>;
}

export function TxTransferFields({ core, onPatch, accounts, logoMap }: Readonly<Props>) {
  const { t } = useTranslation('transactions');

  return (
    <div className="space-y-3">
      <div className="flex gap-3 flex-wrap">
        <FormGroup label={t('modal.amount')}>
          <DecimalInput
            value={core.amount}
            onChange={(e) => onPatch({ amount: e.target.value })}
            placeholder="0,00"
          />
        </FormGroup>
        <FormGroup label={t('modal.description')}>
          <Input
            type="text"
            value={core.description}
            onChange={(e) => onPatch({ description: e.target.value })}
            placeholder={t('modal.description_placeholder_transfer')}
          />
        </FormGroup>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TransferAccountsRow
          value={core}
          onChange={onPatch}
          accounts={accounts}
          logoMap={logoMap}
        />
      </div>
    </div>
  );
}
