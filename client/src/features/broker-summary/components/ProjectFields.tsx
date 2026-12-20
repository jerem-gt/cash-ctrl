import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert, DecimalInput, FormGroup, Input, Select } from '@/components/ui';
import { fmtCurrency } from '@/lib/format';

import type { ProjectComputation } from '../lib/project';
import { type BrokerSettings, isCountInput, PROJECT_TYPES } from '../lib/settings';

interface Props {
  settings: BrokerSettings;
  update: (patch: Partial<BrokerSettings>) => void;
  project: ProjectComputation;
}

type AmountField = 'projectPrice' | 'projectWorks' | 'projectNotaryFees' | 'projectDownPayment';

const AMOUNT_FIELDS = [
  ['projectPrice', 'price'],
  ['projectWorks', 'works'],
  ['projectNotaryFees', 'notary_fees'],
  ['projectDownPayment', 'down_payment'],
] as const satisfies readonly (readonly [AmountField, string])[];

export function ProjectFields({ settings, update, project }: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const id = useId();
  const shortfall =
    project.savingsAfter !== null && project.savingsAfter < 0 ? -project.savingsAfter : null;
  return (
    <div className="space-y-4">
      <FormGroup label={t('project.type')} htmlFor={`${id}-type`}>
        <Select
          id={`${id}-type`}
          value={settings.projectType}
          onChange={(e) =>
            update({ projectType: PROJECT_TYPES.find((p) => p === e.target.value) ?? '' })
          }
        >
          <option value="">{t('profile.unset')}</option>
          {PROJECT_TYPES.map((p) => (
            <option key={p} value={p}>
              {t(`project.type_${p}`)}
            </option>
          ))}
        </Select>
      </FormGroup>
      <div className="grid grid-cols-2 gap-3">
        {AMOUNT_FIELDS.map(([field, key]) => (
          <FormGroup key={field} label={t(`project.${key}`)} htmlFor={`${id}-${key}`}>
            <DecimalInput
              id={`${id}-${key}`}
              aria-describedby={key === 'notary_fees' ? `${id}-fees-hint` : undefined}
              value={settings[field]}
              onChange={(e) => update({ [field]: e.target.value })}
            />
          </FormGroup>
        ))}
      </div>
      <p id={`${id}-fees-hint`} className="text-xs text-content-muted">
        {t('project.notary_fees_hint')}
      </p>
      <FormGroup label={t('project.years')} htmlFor={`${id}-years`}>
        <Input
          id={`${id}-years`}
          inputMode="numeric"
          value={settings.projectYears}
          onChange={(e) => {
            if (isCountInput(e.target.value)) update({ projectYears: e.target.value });
          }}
        />
      </FormGroup>
      {shortfall !== null && (
        <Alert variant="warning">
          {t('project.down_payment_too_high', { amount: fmtCurrency(shortfall) })}
        </Alert>
      )}
    </div>
  );
}
