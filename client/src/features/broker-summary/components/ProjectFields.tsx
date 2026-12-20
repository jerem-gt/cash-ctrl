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
  | 'projectSurfaceMin'
  | 'projectSurface'
  | 'projectWorks'
  | 'projectNotaryFees'
  | 'projectDownPayment'
  | 'projectRate'
  | 'projectInsuranceRate';

const DECIMAL_FIELDS = [
  ['projectPriceMin', 'price_min'],
  ['projectPrice', 'price'],
  ['projectSurfaceMin', 'surface_min'],
  ['projectSurface', 'surface'],
  ['projectWorks', 'works'],
  ['projectNotaryFees', 'notary_fees'],
  ['projectDownPayment', 'down_payment'],
] as const satisfies readonly (readonly [DecimalField, string])[];

const RATE_FIELDS = [
  ['projectRate', 'rate'],
  ['projectInsuranceRate', 'insurance_rate'],
] as const satisfies readonly (readonly [DecimalField, string])[];

type DecimalKey = (typeof DECIMAL_FIELDS)[number][1] | (typeof RATE_FIELDS)[number][1];

/** Aide qui décrit chaque champ, pour les lecteurs d'écran. */
const HINTS: Partial<Record<DecimalKey, string>> = {
  price_min: 'minimums',
  surface_min: 'minimums',
  notary_fees: 'notary_fees',
  rate: 'rates',
  insurance_rate: 'rates',
};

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
  const decimalField = (field: DecimalField, key: DecimalKey) => (
    <FormGroup key={field} label={t(`project.${key}`)} htmlFor={`${id}-${key}`}>
      <DecimalInput
        id={`${id}-${key}`}
        aria-describedby={HINTS[key] && `${id}-${HINTS[key]}-hint`}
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
        {DECIMAL_FIELDS.map(([field, key]) => decimalField(field, key))}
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
        {RATE_FIELDS.map(([field, key]) => decimalField(field, key))}
      </div>
      <div className="space-y-1 text-xs text-content-muted">
        <p id={`${id}-minimums-hint`}>{t('project.minimums_hint')}</p>
        <p id={`${id}-notary_fees-hint`}>{t('project.notary_fees_hint')}</p>
        <p id={`${id}-rates-hint`}>{t('project.rates_hint')}</p>
      </div>
      {textField('projectDownPaymentSource', 'down_payment_source')}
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
