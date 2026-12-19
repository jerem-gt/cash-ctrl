import type { Account, BrokerSummary, BrokerSummaryLine } from '@cashctrl/types';
import type { ReactNode } from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert, Card, DecimalInput, FormGroup, Input, Select } from '@/components/ui';
import { AVAILABILITIES, isAvailability } from '@/lib/availability';
import { fmtPercent } from '@/lib/format';

import {
  enteredSalarySource,
  isRentLine,
  isReplacedLine,
  isSalaryLine,
  isSavingsPlanLine,
  lineKey,
  parseAmount,
  savingsKindOf,
  selectableAccounts,
  VARIABLE_NET_RATE,
} from '../lib/calc';
import { type BrokerSettings, isYearInput } from '../lib/settings';
import { type LineFlag, LineSelector } from './LineSelector';

const withKey = (keys: number[], key: number, present: boolean): number[] => {
  const others = keys.filter((k) => k !== key);
  return present ? [...others, key] : others;
};

interface Props {
  settings: BrokerSettings;
  update: (patch: Partial<BrokerSettings>) => void;
  summary: BrokerSummary;
  accounts: Account[];
  doubleCountRisk: boolean;
  loansWithoutSchedule: Account[];
}

function Section({
  title,
  hint,
  children,
}: Readonly<{ title: string; hint?: string; children: ReactNode }>) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-[11px] font-medium uppercase tracking-wider text-content-subtle">
          {title}
        </h3>
        {hint !== undefined && <p className="text-xs text-content-muted mt-1">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function AccountsSection({
  settings,
  update,
  accounts,
}: Readonly<Pick<Props, 'settings' | 'update' | 'accounts'>>) {
  const { t } = useTranslation('brokerSummary');
  const options = selectableAccounts(accounts);

  const toggle = (id: number) => {
    const excluded = settings.excludedAccounts.includes(id)
      ? settings.excludedAccounts.filter((x) => x !== id)
      : [...settings.excludedAccounts, id];
    update({ excludedAccounts: excluded });
  };

  const setKind = (id: number, value: string) => {
    const savingsKinds = { ...settings.savingsKinds };
    if (isAvailability(value)) savingsKinds[String(id)] = value;
    else delete savingsKinds[String(id)];
    update({ savingsKinds });
  };

  // Option vide : le compte suit la disponibilité de son type.
  const typeLabel = (account: Account) =>
    account.availability === null
      ? t('settings.kind_missing')
      : t('settings.kind_from_type', { value: t(`settings.kind_${account.availability}`) });

  if (options.length === 0) {
    return <p className="text-sm text-content-subtle">{t('settings.accounts_none')}</p>;
  }

  return (
    <ul className="divide-y divide-line-subtle">
      {options.map((account) => {
        const included = !settings.excludedAccounts.includes(account.id);
        return (
          <li key={account.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
            <label className="flex items-center gap-2 min-w-0 flex-1 basis-40 text-sm text-content">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-brand-600"
                checked={included}
                onChange={() => toggle(account.id)}
                aria-label={t('settings.include_account', { name: account.name })}
              />
              <span className="min-w-0 wrap-break-word">
                {account.name}
                <span className="text-content-subtle"> · {account.bank}</span>
              </span>
            </label>
            {included && (
              <Select
                className="sm:w-80!"
                value={settings.savingsKinds[String(account.id)] ?? ''}
                error={savingsKindOf(account, settings) === null}
                onChange={(e) => setKind(account.id, e.target.value)}
                aria-label={t('settings.kind_for', { name: account.name })}
              >
                <option value="">{typeLabel(account)}</option>
                {AVAILABILITIES.map((a) => (
                  <option key={a} value={a}>
                    {t(`settings.kind_${a}`)}
                  </option>
                ))}
              </Select>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function BrokerSettingsPanel({
  settings,
  update,
  summary,
  accounts,
  doubleCountRisk,
  loansWithoutSchedule,
}: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const baseId = useId();
  const salarySource = enteredSalarySource(settings);
  const variableIgnored =
    parseAmount(settings.payslipVariableGross) !== null && salarySource !== 'payslip';

  const incomeFlags = (line: BrokerSummaryLine, name: string): LineFlag[] => {
    const key = String(lineKey(line));
    const replaced = isReplacedLine(line, settings);
    const savingsPlan = isSavingsPlanLine(line, settings);
    const flags: LineFlag[] = [];
    if (salarySource !== null && !savingsPlan) {
      flags.push({
        label: t(`settings.replaced_by_${salarySource}`),
        aria: t('settings.replaced_for', { name }),
        checked: replaced,
        onChange: (checked) =>
          update({ replacedLines: { ...settings.replacedLines, [key]: checked } }),
      });
    }
    if (!replaced && (savingsPlan || !isSalaryLine(line))) {
      flags.push({
        label: t('settings.savings_plan'),
        aria: t('settings.savings_plan_for', { name }),
        checked: savingsPlan,
        onChange: (checked) =>
          update({ savingsPlanLines: { ...settings.savingsPlanLines, [key]: checked } }),
      });
    }
    return flags;
  };

  const updateExpense = (line: BrokerSummaryLine, retained: boolean, ending: boolean) => {
    const key = lineKey(line);
    update({
      expenseLines: withKey(settings.expenseLines, key, retained),
      endingLines: withKey(settings.endingLines, key, ending),
      expenseChosen: true,
    });
  };

  return (
    <Card className="space-y-6 print:hidden">
      <h2 className="font-display text-lg tracking-tight">{t('settings.title')}</h2>

      {loansWithoutSchedule.length > 0 && (
        <Alert variant="warning">
          {t('settings.loans_without_schedule', {
            names: loansWithoutSchedule.map((a) => a.name).join(', '),
          })}
        </Alert>
      )}

      <FormGroup label={t('settings.name')} htmlFor={`${baseId}-name`}>
        <Input
          id={`${baseId}-name`}
          value={settings.name}
          onChange={(e) => update({ name: e.target.value })}
        />
        <p className="text-xs text-content-muted">{t('settings.name_hint')}</p>
      </FormGroup>

      <Section title={t('settings.accounts_title')} hint={t('settings.accounts_hint')}>
        <AccountsSection settings={settings} update={update} accounts={accounts} />
      </Section>

      <Section title={t('settings.income_title')} hint={t('settings.income_hint')}>
        <LineSelector
          lines={summary.income}
          months={summary.months}
          selected={settings.incomeLines}
          flagsOf={incomeFlags}
          emptyLabel={t('settings.income_none')}
          onToggle={(line, checked) =>
            update({ incomeLines: withKey(settings.incomeLines, lineKey(line), checked) })
          }
        />
        {doubleCountRisk && <Alert variant="warning">{t('settings.double_count')}</Alert>}
      </Section>

      <Section title={t('settings.expense_title')} hint={t('settings.expense_hint')}>
        <LineSelector
          lines={summary.expense}
          months={summary.months}
          selected={settings.expenseLines}
          flagsOf={(line, name) => [
            {
              label: t('settings.ends'),
              aria: t('settings.ends_for', { name }),
              checked: settings.endingLines.includes(lineKey(line)),
              onChange: (checked) => updateExpense(line, true, checked),
            },
          ]}
          emptyLabel={t('settings.expense_none')}
          onToggle={(line, checked) => updateExpense(line, checked, checked && isRentLine(line))}
        />
      </Section>

      <Section title={t('settings.payslip_title')} hint={t('settings.payslip_hint')}>
        <div className="flex flex-wrap items-end gap-3">
          <FormGroup label={t('settings.payslip_net')} htmlFor={`${baseId}-net`}>
            <DecimalInput
              id={`${baseId}-net`}
              value={settings.payslipNet}
              onChange={(e) => update({ payslipNet: e.target.value })}
            />
          </FormGroup>
          <FormGroup label={t('settings.payslip_months')} htmlFor={`${baseId}-months`}>
            <DecimalInput
              id={`${baseId}-months`}
              value={settings.payslipMonths}
              onChange={(e) => update({ payslipMonths: e.target.value })}
            />
          </FormGroup>
          <FormGroup label={t('settings.payslip_variable')} htmlFor={`${baseId}-variable`}>
            <DecimalInput
              id={`${baseId}-variable`}
              aria-describedby={`${baseId}-variable-hint`}
              value={settings.payslipVariableGross}
              onChange={(e) => update({ payslipVariableGross: e.target.value })}
            />
          </FormGroup>
        </div>
        <p id={`${baseId}-variable-hint`} className="text-xs text-content-muted">
          {t('settings.payslip_variable_hint', { rate: fmtPercent(VARIABLE_NET_RATE) })}
        </p>
        {variableIgnored && <Alert variant="warning">{t('settings.variable_ignored')}</Alert>}
      </Section>

      <Section title={t('settings.tax_title')} hint={t('settings.tax_hint')}>
        <div className="flex flex-wrap items-end gap-3">
          <FormGroup label={t('settings.tax_year')} htmlFor={`${baseId}-tax-year`}>
            <Input
              id={`${baseId}-tax-year`}
              inputMode="numeric"
              maxLength={4}
              value={settings.taxYear}
              onChange={(e) => {
                if (isYearInput(e.target.value)) update({ taxYear: e.target.value });
              }}
            />
          </FormGroup>
          <FormGroup label={t('settings.tax_salaries')} htmlFor={`${baseId}-tax-salaries`}>
            <DecimalInput
              id={`${baseId}-tax-salaries`}
              value={settings.taxSalaries}
              onChange={(e) => update({ taxSalaries: e.target.value })}
            />
          </FormGroup>
          <FormGroup label={t('settings.tax_rfr')} htmlFor={`${baseId}-tax-rfr`}>
            <DecimalInput
              id={`${baseId}-tax-rfr`}
              value={settings.taxRfr}
              onChange={(e) => update({ taxRfr: e.target.value })}
            />
          </FormGroup>
        </div>
        <p className="text-xs text-content-muted">{t('settings.tax_rfr_hint')}</p>
      </Section>

      {summary.loans.length > 0 && (
        <Section title={t('settings.insurance_title')} hint={t('settings.insurance_hint')}>
          <div className="flex flex-wrap items-end gap-3">
            {summary.loans.map((loan) => (
              <FormGroup
                key={loan.account_id}
                label={loan.name}
                htmlFor={`${baseId}-ins-${loan.account_id}`}
              >
                <DecimalInput
                  id={`${baseId}-ins-${loan.account_id}`}
                  aria-label={t('settings.insurance_for', { name: loan.name })}
                  value={settings.loanInsurance[String(loan.account_id)] ?? ''}
                  onChange={(e) =>
                    update({
                      loanInsurance: {
                        ...settings.loanInsurance,
                        [String(loan.account_id)]: e.target.value,
                      },
                    })
                  }
                />
              </FormGroup>
            ))}
          </div>
        </Section>
      )}

      <Section title={t('settings.notes_title')}>
        <label htmlFor={`${baseId}-notes`} className="sr-only">
          {t('settings.notes')}
        </label>
        <textarea
          id={`${baseId}-notes`}
          rows={5}
          value={settings.notes}
          placeholder={t('settings.notes_placeholder')}
          onChange={(e) => update({ notes: e.target.value })}
          className="w-full px-3 py-2 text-sm bg-surface-muted border border-line rounded-lg outline-none focus:ring-1 focus:border-brand-500 focus:ring-brand-500/20 transition-all"
        />
      </Section>
    </Card>
  );
}
