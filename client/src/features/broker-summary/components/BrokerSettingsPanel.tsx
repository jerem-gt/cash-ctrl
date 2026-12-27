import type { Account, BrokerSummary, BrokerSummaryLine } from '@cashctrl/types';
import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert, Button, DecimalInput, FormGroup, Input, Select } from '@/components/ui';
import { AVAILABILITIES, isAvailability } from '@/lib/availability';
import { fmtCurrency, fmtPercent } from '@/lib/format';

import {
  type BrokerComputation,
  enteredSalarySource,
  isHomeSavingsPlan,
  isMainHomePurchase,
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
import { projectLabel } from '../lib/labels';
import type { ProjectComputation } from '../lib/project';
import { type BrokerSettings, DEFAULT_SETTINGS, isYearInput } from '../lib/settings';
import { isRetirementPlan, savingsCapacity } from '../lib/track-record';
import { IncomeHistoryFields } from './IncomeHistoryFields';
import { type LineFlag, LineSelector } from './LineSelector';
import { ProfileFields } from './ProfileFields';
import { ProjectFields } from './ProjectFields';
import { FieldGroup, SettingsSection } from './SettingsSection';

/** Champs absents du résumé : leur saisie suffit à ne plus afficher « À compléter ». */
const OTHER_PROFILE_FIELDS = [
  'phone',
  'email',
  'birthDate',
  'familyStatus',
  'children',
  'employer',
  'jobSince',
  'careerSince',
  'mainBank',
  'firstTimeBuyer',
] as const;
const OTHER_PROJECT_FIELDS = [
  'projectLocation',
  'projectSurfaceMin',
  'projectSurface',
  'projectPriceMin',
  'projectWorks',
  'projectNotaryFees',
  'projectDownPayment',
  'projectDownPaymentSource',
  'projectYears',
  'projectRate',
  'projectInsuranceRate',
  'projectTimeline',
] as const;

type SectionId = 'profile' | 'project' | 'income' | 'expense' | 'accounts' | 'notes';

const withKey = (keys: number[], key: number, present: boolean): number[] => {
  const others = keys.filter((k) => k !== key);
  return present ? [...others, key] : others;
};

interface Props {
  settings: BrokerSettings;
  update: (patch: Partial<BrokerSettings>) => void;
  summary: BrokerSummary;
  accounts: Account[];
  computation: BrokerComputation;
  project: ProjectComputation;
  onClear: () => void;
}

function AccountsSection({
  settings,
  update,
  accounts,
}: Readonly<Pick<Props, 'settings' | 'update' | 'accounts'>>) {
  const { t } = useTranslation('brokerSummary');
  const baseId = useId();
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
            <label className="flex items-center gap-2 min-w-0 flex-1 basis-32 text-sm text-content">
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
                className="w-40! shrink-0"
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
            {included && isHomeSavingsPlan(account) && (
              <div className="flex w-full flex-wrap items-center gap-2 pl-6 text-xs text-content-muted">
                <label htmlFor={`${baseId}-rate-${account.id}`}>{t('settings.rate')}</label>
                <DecimalInput
                  id={`${baseId}-rate-${account.id}`}
                  className="w-20!"
                  aria-label={t('settings.rate_for', { name: account.name })}
                  value={settings.accountRates[String(account.id)] ?? ''}
                  onChange={(e) =>
                    update({
                      accountRates: {
                        ...settings.accountRates,
                        [String(account.id)]: e.target.value,
                      },
                    })
                  }
                />
                {account.opening_date === null && <span>{t('settings.opening_date_missing')}</span>}
              </div>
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
  computation,
  project,
  onClear,
}: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const [openSection, setOpenSection] = useState<SectionId | null>('profile');
  const { doubleCountRisk, loansWithoutSchedule } = computation;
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

  const section = (id: SectionId) => ({
    isOpen: openSection === id,
    onToggle: () => setOpenSection((current) => (current === id ? null : id)),
  });

  const emptyLabel = (others: readonly (keyof BrokerSettings)[]) =>
    others.some((field) => settings[field] !== DEFAULT_SETTINGS[field])
      ? t('settings.partial')
      : t('settings.empty');
  const profileSummary = [
    settings.name.trim(),
    settings.job.trim(),
    settings.contract === '' ? '' : t(`profile.contract_${settings.contract}`),
  ].filter(Boolean);
  const notes = settings.notes.trim();
  const banks = [...new Set(selectableAccounts(accounts).map((a) => a.bank))].toSorted((a, b) =>
    a.localeCompare(b),
  );
  const capacity = savingsCapacity(summary, settings);

  return (
    <section
      aria-label={t('settings.title')}
      className="flex flex-col overflow-hidden rounded-2xl border border-line-subtle bg-surface shadow-sm xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] print:hidden"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line-subtle py-2 pr-2 pl-4">
        <p className="text-xs font-medium tracking-widest text-content-muted uppercase">
          {t('settings.title')}
        </p>
        <Button variant="danger" size="sm" aria-label={t('settings.clear')} onClick={onClear}>
          <Trash2 size={14} className="mr-1.5" />
          {t('settings.clear_short')}
        </Button>
      </div>
      <div className="min-h-0 xl:overflow-y-auto">
        <SettingsSection
          title={t('profile.title')}
          summary={profileSummary.join(' · ') || emptyLabel(OTHER_PROFILE_FIELDS)}
          {...section('profile')}
        >
          <ProfileFields settings={settings} update={update} banks={banks} />
        </SettingsSection>

        <SettingsSection
          title={t('project.title')}
          summary={
            projectLabel(t, settings.projectType, project.price) || emptyLabel(OTHER_PROJECT_FIELDS)
          }
          needsCheck={project.shortfall !== null || project.isPriceMinIgnored}
          {...section('project')}
        >
          <ProjectFields settings={settings} update={update} project={project} />
        </SettingsSection>

        <SettingsSection
          title={t('settings.income_title')}
          summary={
            computation.incomeTotal > 0
              ? t('settings.average', { amount: fmtCurrency(computation.incomeTotal) })
              : t('settings.empty')
          }
          needsCheck={doubleCountRisk || variableIgnored}
          {...section('income')}
        >
          <p className="text-xs text-content-muted">{t('settings.income_hint')}</p>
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
          <FieldGroup title={t('settings.payslip_title')} hint={t('settings.payslip_hint')}>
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
          </FieldGroup>
          <FieldGroup title={t('settings.tax_title')} hint={t('settings.tax_hint')}>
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
          </FieldGroup>
          {computation.incomeTotal > 0 && computation.affordableWithoutVariable === null && (
            <p className="text-xs text-content-muted">{t('settings.fixed_payment_hint')}</p>
          )}
          <IncomeHistoryFields settings={settings} update={update} summary={summary} />
        </SettingsSection>

        <SettingsSection
          title={t('settings.expense_title')}
          summary={t('settings.average', {
            amount: fmtCurrency(computation.monthlyCommitments + computation.endingTotal),
          })}
          needsCheck={loansWithoutSchedule.length > 0}
          {...section('expense')}
        >
          {loansWithoutSchedule.length > 0 && (
            <Alert variant="warning">
              {t('settings.loans_without_schedule', {
                names: loansWithoutSchedule.map((a) => a.name).join(', '),
              })}
            </Alert>
          )}
          <p className="text-xs text-content-muted">{t('settings.expense_hint')}</p>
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
            onToggle={(line, checked) =>
              updateExpense(
                line,
                checked,
                checked && isRentLine(line) && isMainHomePurchase(settings),
              )
            }
          />
          {summary.loans.length > 0 && (
            <FieldGroup title={t('settings.insurance_title')} hint={t('settings.insurance_hint')}>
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
            </FieldGroup>
          )}
          {capacity !== null && (
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-sm text-content">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-brand-600"
                  aria-describedby={`${baseId}-capacity-hint`}
                  checked={settings.showSavingsCapacity}
                  onChange={(e) => update({ showSavingsCapacity: e.target.checked })}
                />
                {t('settings.savings_capacity', { amount: fmtCurrency(capacity) })}
              </label>
              <p id={`${baseId}-capacity-hint`} className="text-xs text-content-muted">
                {t('settings.savings_capacity_hint')}
              </p>
            </div>
          )}
        </SettingsSection>

        <SettingsSection
          title={t('settings.accounts_title')}
          summary={t('settings.accounts_summary', {
            count: computation.savings.length,
            amount: fmtCurrency(computation.savingsTotal),
          })}
          needsCheck={computation.withoutAvailability.length > 0}
          {...section('accounts')}
        >
          <p className="text-xs text-content-muted">{t('settings.accounts_hint')}</p>
          <AccountsSection settings={settings} update={update} accounts={accounts} />
          {computation.homePurchase.some((r) => isRetirementPlan(r.account)) && (
            <Alert variant="info">{t('settings.retirement_plan_note')}</Alert>
          )}
        </SettingsSection>

        <SettingsSection
          title={t('settings.notes_title')}
          summary={notes === '' ? t('settings.optional') : notes}
          {...section('notes')}
        >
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
        </SettingsSection>
      </div>
    </section>
  );
}
