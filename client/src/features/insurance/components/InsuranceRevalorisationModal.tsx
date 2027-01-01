import type { InsuranceSupportView } from '@cashctrl/types';
import { type SubmitEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, DateField, DecimalInput, FormGroup, ModalFrame, showToast } from '@/components/ui';
import { useRevalorisation } from '@/features/insurance/hooks/useInsurance';
import { useNewValuePair } from '@/features/insurance/hooks/useNewValuePair';
import { useSupportValueAt } from '@/features/insurance/hooks/useSupportValueAt';
import { today } from '@/lib/dateUtils';
import { fmtCurrency, fmtDate } from '@/lib/format';

interface Props {
  accountId: number;
  support: InsuranceSupportView;
  onClose: () => void;
}

export function InsuranceRevalorisationModal({ accountId, support, onClose }: Readonly<Props>) {
  const { t } = useTranslation('insurance');
  const { t: tc } = useTranslation('common');
  const [date, setDate] = useState(today);
  const valueAtDate = useSupportValueAt(accountId, support, date);
  const { amount, newValue, onAmountChange, onNewValueChange } = useNewValuePair(valueAtDate);
  const revalorisation = useRevalorisation(accountId);
  const isNumber = !Number.isNaN(Number.parseFloat(amount));

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    revalorisation.mutate(
      {
        support_id: support.id,
        amount: Number.parseFloat(amount),
        date,
      },
      {
        onSuccess: () => {
          showToast(t('revalorisation_modal.success'));
          onClose();
        },
      },
    );
  };

  return (
    <ModalFrame
      title={t('revalorisation_modal.title', { support: support.name })}
      subtitle={
        valueAtDate === undefined
          ? t('value_at_date_unknown')
          : t('revalorisation_modal.subtitle', {
              date: fmtDate(date),
              value: fmtCurrency(valueAtDate),
            })
      }
      onClose={revalorisation.isPending ? undefined : onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <FormGroup label={t('revalorisation_modal.new_value_label')} htmlFor="reval-new-value">
          <DecimalInput
            id="reval-new-value"
            value={newValue}
            onChange={(e) => onNewValueChange(e.target.value)}
            autoFocus
          />
          <p className="text-[10px] text-content-subtle mt-1">
            {t('revalorisation_modal.new_value_hint')}
          </p>
        </FormGroup>

        <FormGroup label={t('revalorisation_modal.amount_label')} htmlFor="reval-amount">
          <DecimalInput
            id="reval-amount"
            allowNegative
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            required
          />
          <p className="text-[10px] text-content-subtle mt-1">
            {t('revalorisation_modal.amount_hint')}
          </p>
        </FormGroup>

        <DateField id="reval-date" value={date} onChange={setDate} required />

        <div className="flex gap-2 justify-end mt-1">
          <Button type="button" onClick={onClose} disabled={revalorisation.isPending}>
            {tc('cancel')}
          </Button>
          <Button variant="primary" type="submit" disabled={!isNumber || revalorisation.isPending}>
            {revalorisation.isPending ? tc('loading') : tc('save')}
          </Button>
        </div>
      </form>
    </ModalFrame>
  );
}
