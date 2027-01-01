import type { InsuranceSupportView } from '@cashctrl/types';
import { type SubmitEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, DateField, DecimalInput, FormGroup, ModalFrame, showToast } from '@/components/ui';
import { useInterets } from '@/features/insurance/hooks/useInsurance';
import { useNewValuePair } from '@/features/insurance/hooks/useNewValuePair';
import { useSupportValueAt } from '@/features/insurance/hooks/useSupportValueAt';
import { today } from '@/lib/dateUtils';
import { fmtCurrency, fmtDate } from '@/lib/format';

// Les intérêts d'une année sont publiés au premier trimestre suivant : on propose alors le 31/12
function defaultInterestDate(): string {
  const now = new Date();
  return now.getMonth() < 3 ? `${now.getFullYear() - 1}-12-31` : today();
}

interface Props {
  accountId: number;
  support: InsuranceSupportView;
  onClose: () => void;
}

export function InsuranceInteretsModal({ accountId, support, onClose }: Readonly<Props>) {
  const { t } = useTranslation('insurance');
  const { t: tc } = useTranslation('common');
  const [date, setDate] = useState(defaultInterestDate);
  const valueAtDate = useSupportValueAt(accountId, support, date);
  const { amount, newValue, onAmountChange, onNewValueChange } = useNewValuePair(valueAtDate);
  const interets = useInterets(accountId);
  const isPositive = Number.parseFloat(amount) > 0;

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    interets.mutate(
      { support_id: support.id, amount: Number.parseFloat(amount), date },
      {
        onSuccess: () => {
          showToast(t('interets_modal.success'));
          onClose();
        },
      },
    );
  };

  return (
    <ModalFrame
      title={t('interets_modal.title', { support: support.name })}
      onClose={interets.isPending ? undefined : onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <FormGroup label={t('interets_modal.new_value_label')} htmlFor="interets-new-value">
          <DecimalInput
            id="interets-new-value"
            value={newValue}
            onChange={(e) => onNewValueChange(e.target.value)}
            autoFocus
          />
          <p className="text-[10px] text-content-subtle mt-1">
            {t('interets_modal.new_value_hint')}
          </p>
        </FormGroup>

        <FormGroup label={t('interets_modal.amount_label')} htmlFor="interets-amount">
          <DecimalInput
            id="interets-amount"
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            required
          />
          <p className="text-[10px] text-content-subtle mt-1">
            {valueAtDate === undefined
              ? t('value_at_date_unknown')
              : t('interets_modal.balance_at', {
                  date: fmtDate(date),
                  value: fmtCurrency(valueAtDate),
                })}
          </p>
        </FormGroup>

        <DateField id="interets-date" value={date} onChange={setDate} required />

        <div className="flex gap-2 justify-end mt-1">
          <Button type="button" onClick={onClose} disabled={interets.isPending}>
            {tc('cancel')}
          </Button>
          <Button variant="primary" type="submit" disabled={!isPositive || interets.isPending}>
            {interets.isPending ? tc('loading') : tc('save')}
          </Button>
        </div>
      </form>
    </ModalFrame>
  );
}
