import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert, DecimalInput, FormGroup, Input, Select } from '@/components/ui';
import { isCountInput } from '@/lib/amountInput';
import { fmtCurrency } from '@/lib/format';

import type { ProjectComputation } from '../lib/project';
import { type BrokerSettings, PROJECT_TYPES } from '../lib/settings';

interface Props {
  settings: BrokerSettings;
  update: (patch: Partial<BrokerSettings>) => void;
  project: ProjectComputation;
}

type DecimalField =
  | 'projectPriceMin'
  | 'projectPrice'
  | 'projectSurface'
  | 'projectWorks'
  | 'projectNotaryFees'
  | 'projectDownPayment';

const DECIMAL_FIELDS = [
  ['projectPriceMin', 'price_min'],
  ['projectPrice', 'price'],
  ['projectSurface', 'surface'],
  ['projectWorks', 'works'],
  ['projectNotaryFees', 'notary_fees'],
  ['projectDownPayment', 'down_payment'],
] as const satisfies readonly (readonly [DecimalField, string])[];

const HINTED_FIELDS: ReadonlySet<(typeof DECIMAL_FIELDS)[number][1]> = new Set([
  'price_min',
  'notary_fees',
]);

type TextField = 'projectLocation' | 'projectDownPaymentSource' | 'projectTimeline';

export function ProjectFields({ settings, update, project }: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const id = useId();
  const textField = (field: TextField, key: 'location' | 'down_payment_source' | 'timeline') => (
    <FormGroup label={t(`project.${key}`)} htmlFor={`${id}-${key}`}>
      <Input
        id={`${id}-${key}`}
        maxLength={80}
        placeholder={t(`project.${key}_placeholder`)}
        value={settings[field]}
        onChange={(e) => update({ [field]: e.target.value })}
      />
    </FormGroup>
  );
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
      {textField('projectLocation', 'location')}
      <div className="grid grid-cols-2 items-end gap-3">
        {DECIMAL_FIELDS.map(([field, key]) => (
          <FormGroup key={field} label={t(`project.${key}`)} htmlFor={`${id}-${key}`}>
            <DecimalInput
              id={`${id}-${key}`}
              aria-describedby={HINTED_FIELDS.has(key) ? `${id}-${key}-hint` : undefined}
              value={settings[field]}
              onChange={(e) => update({ [field]: e.target.value })}
            />
          </FormGroup>
        ))}
      </div>
      <div className="space-y-1 text-xs text-content-muted">
        <p id={`${id}-price_min-hint`}>{t('project.price_min_hint')}</p>
        <p id={`${id}-notary_fees-hint`}>{t('project.notary_fees_hint')}</p>
      </div>
      {textField('projectDownPaymentSource', 'down_payment_source')}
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
      {textField('projectTimeline', 'timeline')}
      {project.isPriceMinIgnored && (
        <Alert variant="warning">{t('project.price_min_ignored')}</Alert>
      )}
      {project.shortfall !== null && (
        <Alert variant="warning">
          {t('project.down_payment_too_high', { amount: fmtCurrency(project.shortfall) })}
        </Alert>
      )}
    </div>
  );
}
