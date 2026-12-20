import type { BrokerSummary } from '@cashctrl/types';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { DecimalInput } from '@/components/ui';

import type { BrokerSettings } from '../lib/settings';
import { historyYears, recordedSavingsPlan } from '../lib/track-record';
import { FieldGroup } from './SettingsSection';

interface Props {
  settings: BrokerSettings;
  update: (patch: Partial<BrokerSettings>) => void;
  summary: BrokerSummary;
}

/** Variable et épargne salariale sur trois ans : prouve au courtier leur régularité. */
export function IncomeHistoryFields({ settings, update, summary }: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const cell = (
    field: 'variableHistory' | 'savingsPlanHistory',
    year: string,
    label: string,
    recorded: number | null,
  ) => (
    <DecimalInput
      aria-label={label}
      placeholder={recorded === null ? undefined : String(recorded)}
      value={settings[field][year] ?? ''}
      onChange={(e) => update({ [field]: { ...settings[field], [year]: e.target.value } })}
    />
  );
  return (
    <FieldGroup title={t('history.title')} hint={t('history.hint')}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-xs text-content-muted">
        <span>{t('history.year')}</span>
        <span>{t('history.variable')}</span>
        <span>{t('history.savings_plan')}</span>
        {historyYears().map((year) => (
          <Fragment key={year}>
            <span className="text-sm tabular-nums text-content">{year}</span>
            {cell('variableHistory', year, t('history.variable_for', { year }), null)}
            {cell(
              'savingsPlanHistory',
              year,
              t('history.savings_plan_for', { year }),
              recordedSavingsPlan(summary, settings, year),
            )}
          </Fragment>
        ))}
      </div>
    </FieldGroup>
  );
}
