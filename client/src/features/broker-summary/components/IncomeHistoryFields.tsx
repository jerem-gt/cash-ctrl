import type { BrokerSummary } from '@cashctrl/types';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { DecimalInput } from '@/components/ui';
import { fmtAmount } from '@/lib/format';

import type { BrokerSettings } from '../lib/settings';
import { hasAmount, historyRow, historyYears, recordedSavingsPlan } from '../lib/track-record';
import { FieldGroup } from './SettingsSection';

interface Props {
  settings: BrokerSettings;
  update: (patch: Partial<BrokerSettings>) => void;
  summary: BrokerSummary;
}

/** Variable et épargne salariale sur trois ans : prouve au courtier leur régularité. */
export function IncomeHistoryFields({ settings, update, summary }: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const withoutYear = (year: string) => settings.proratedYears.filter((y) => y !== year);
  const cell = (
    field: 'variableHistory' | 'savingsPlanHistory',
    year: string,
    label: string,
    recorded: number | null,
  ) => (
    <DecimalInput
      aria-label={label}
      placeholder={recorded === null ? undefined : fmtAmount(recorded)}
      value={settings[field][year] ?? ''}
      onChange={(e) => {
        const patch = { [field]: { ...settings[field], [year]: e.target.value } };
        const isEmptied = !hasAmount(historyRow(summary, { ...settings, ...patch }, year));
        update(isEmptied ? { ...patch, proratedYears: withoutYear(year) } : patch);
      }}
    />
  );
  const toggleProrated = (year: string, checked: boolean) => {
    const others = withoutYear(year);
    update({ proratedYears: checked ? [...others, year] : others });
  };
  return (
    <FieldGroup title={t('history.title')} hint={t('history.hint')}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-3 gap-y-2 text-xs text-content-muted">
        <span>{t('history.year')}</span>
        <span>{t('history.variable')}</span>
        <span>{t('history.savings_plan')}</span>
        {historyYears().map((year) => (
          <Fragment key={year}>
            <span className="pt-2 text-sm tabular-nums text-content">{year}</span>
            {cell('variableHistory', year, t('history.variable_for', { year }), null)}
            {cell(
              'savingsPlanHistory',
              year,
              t('history.savings_plan_for', { year }),
              recordedSavingsPlan(summary, settings, year),
            )}
            {hasAmount(historyRow(summary, settings, year)) && (
              <label className="col-span-2 col-start-2 flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-brand-600"
                  aria-label={t('history.prorated_for', { year })}
                  checked={settings.proratedYears.includes(year)}
                  onChange={(e) => toggleProrated(year, e.target.checked)}
                />
                {t('history.prorated')}
              </label>
            )}
          </Fragment>
        ))}
      </div>
    </FieldGroup>
  );
}
