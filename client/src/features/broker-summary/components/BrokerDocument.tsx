import type { Account, BrokerSummary } from '@cashctrl/types';
import { Mail, Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { isRealDate, today } from '@/lib/dateUtils';
import {
  fmt,
  fmtCurrency,
  fmtDate,
  fmtMonthYear,
  fmtPercent,
  fmtPhone,
  formatNumber,
} from '@/lib/format';

import {
  type BrokerComputation,
  groupPlainAccounts,
  type IncomeRow,
  isHomeSavingsPlan,
  lineName,
  MAX_DEBT_RATIO,
  parseAmount,
  type SavingsRow,
  VARIABLE_NET_RATE,
} from '../lib/calc';
import { ageAt, type ProjectComputation } from '../lib/project';
import type { BrokerSettings } from '../lib/settings';
import {
  buildHistory,
  careerYears,
  type HistoryRow,
  prorataStart,
  savingsCapacity,
} from '../lib/track-record';
import { PAPER, PaperHeader } from './Paper';

interface Props {
  name: string;
  summary: BrokerSummary;
  settings: BrokerSettings;
  computation: BrokerComputation;
  project: ProjectComputation;
}

const TH = 'text-left font-medium text-content-muted pb-2 pr-3 align-bottom print:pb-1';
const THR = 'text-right font-medium text-content-muted pb-2 pl-3 align-bottom print:pb-1';
const TD = 'py-2 pr-3 align-top print:py-1';
const TDR = 'py-2 print:py-1 pl-3 text-right tabular-nums align-top whitespace-nowrap';
const ROW = 'border-t border-line-subtle print:break-inside-avoid';
// Tableaux sans en-tête : le filet du titre de section suffit au-dessus de la première ligne.
const PLAIN_ROW = `${ROW} first:border-t-0`;
const TOTAL_ROW =
  'bg-brand-50 font-semibold text-brand-800 print:break-inside-avoid [&>td:first-child]:rounded-l-md [&>td:first-child]:pl-3 [&>td:last-child]:rounded-r-md [&>td:last-child]:pr-3';
// Selon la largeur du document (et non de l'écran) : colonnes secondaires, ou détail sous le nom.
const WIDE = 'hidden @xl:table-cell print:table-cell';
const NARROW_DETAIL = 'block text-xs text-content-muted @xl:hidden print:hidden';

function DocSection({
  title,
  splittable = false,
  children,
}: Readonly<{ title: string; splittable?: boolean; children: ReactNode }>) {
  return (
    <section
      className={`space-y-2.5 print:space-y-1.5 ${splittable ? '' : 'print:break-inside-avoid'}`}
    >
      <h3 className="print:break-after-avoid border-b-2 border-brand-600 pb-1.5 text-base font-semibold tracking-tight text-brand-800">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Scroll({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="overflow-x-auto print:overflow-visible">{children}</div>;
}

function Muted({ children }: Readonly<{ children: ReactNode }>) {
  return <p className="text-content-muted">{children}</p>;
}

/** « ouvert en mars 2015, taux de 2,5 % » pour un PEL ou un CEL ; vide sinon. */
function useHomeSavingsDetail(rates: BrokerSettings['accountRates']) {
  const { t } = useTranslation('brokerSummary');
  return (account: Account): string => {
    if (!isHomeSavingsPlan(account)) return '';
    const rate = parseAmount(rates[String(account.id)] ?? '');
    return [
      account.opening_date === null
        ? ''
        : t('doc.opened', { date: fmtMonthYear(account.opening_date) }),
      rate === null ? '' : t('doc.rate', { rate: fmtPercent(rate / 100) }),
    ]
      .filter(Boolean)
      .join(', ');
  };
}

function IncomeHistory({ rows, jobSince }: Readonly<{ rows: HistoryRow[]; jobSince: string }>) {
  const { t } = useTranslation('brokerSummary');
  if (rows.length === 0) return null;
  const kinds = (
    [
      ['variable', t('history.variable')],
      ['savingsPlan', t('history.savings_plan')],
    ] as const
  ).filter(([field]) => rows.some((r) => r[field] !== null));
  const start = prorataStart(rows, jobSince);
  return (
    <div className="space-y-1 print:break-inside-avoid">
      <Scroll>
        <table className="w-full @max-xl:text-xs @max-xl:[&_td]:pl-2">
          <caption className="pb-1 text-left font-semibold text-content">
            {t('history.title')}
          </caption>
          <thead>
            <tr>
              <td />
              {rows.map((r) => (
                <th key={r.year} scope="col" className={`${THR} tabular-nums`}>
                  {r.year}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {kinds.map(([field, label]) => (
              <tr key={field} className={ROW}>
                <th scope="row" className={`${TD} text-left font-normal`}>
                  {label}
                </th>
                {rows.map((r) => {
                  const value = r[field];
                  return (
                    <td key={r.year} className={TDR}>
                      {value === null ? t('doc.no_value') : fmt(value)}
                      {field === 'variable' && r.isProrated && (
                        <span className="block text-xs text-content-muted @xl:inline print:inline">
                          {' '}
                          ({t('history.prorated').toLowerCase()})
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
      {rows.some((r) => r.isProrated) && (
        <p className="text-xs text-content-muted">
          {start === ''
            ? t('history.prorated_note')
            : t('history.prorated_note_since', { date: fmtMonthYear(start) })}
        </p>
      )}
    </div>
  );
}

function SavingsGroup({
  title,
  rows,
  total,
  rates,
}: Readonly<{
  title: string;
  rows: SavingsRow[];
  total: number;
  rates: BrokerSettings['accountRates'];
}>) {
  const detailOf = useHomeSavingsDetail(rates);
  const { t } = useTranslation('brokerSummary');
  if (rows.length === 0) return null;
  const { groups, detailed } = groupPlainAccounts(rows);
  return (
    <div className="space-y-1 print:break-inside-avoid">
      <h4 className="pt-1 font-semibold text-content">{title}</h4>
      <Scroll>
        <table className="w-full @xl:table-fixed print:table-fixed">
          <thead>
            <tr>
              <th className={`${TH} @xl:w-[34%] print:w-[34%]`}>{t('doc.col_account')}</th>
              <th className={`${TH} ${WIDE} w-[22%]`}>{t('doc.col_bank')}</th>
              <th className={`${TH} ${WIDE} w-[24%]`}>{t('doc.col_type')}</th>
              <th className={THR}>{t('doc.col_amount')}</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.type} className={ROW}>
                <td className={TD}>
                  {t('doc.grouped_accounts', { number: g.count })}
                  <span className={NARROW_DETAIL}>{g.type}</span>
                </td>
                <td className={`${TD} ${WIDE}`} />
                <td className={`${TD} ${WIDE}`}>{g.type}</td>
                <td className={TDR}>{fmtCurrency(g.amount)}</td>
              </tr>
            ))}
            {detailed.map((r) => (
              <tr key={r.account.id} className={ROW}>
                <td className={TD}>
                  {r.account.name}
                  {detailOf(r.account) !== '' && (
                    <span className="block text-xs text-content-muted">{detailOf(r.account)}</span>
                  )}
                  <span className={NARROW_DETAIL}>
                    {[r.account.bank, r.account.type].filter(Boolean).join(' · ')}
                  </span>
                </td>
                <td className={`${TD} ${WIDE}`}>{r.account.bank}</td>
                <td className={`${TD} ${WIDE}`}>{r.account.type}</td>
                <td className={TDR}>{fmtCurrency(r.amount)}</td>
              </tr>
            ))}
            <tr className={TOTAL_ROW}>
              <td className={TD}>{t('doc.subtotal')}</td>
              <td className={WIDE} />
              <td className={WIDE} />
              <td className={TDR}>{fmtCurrency(total)}</td>
            </tr>
          </tbody>
        </table>
      </Scroll>
    </div>
  );
}

function KeyFigure({
  label,
  value,
  highlight = false,
}: Readonly<{ label: string; value: string; highlight?: boolean }>) {
  return (
    <div
      className={`flex flex-col justify-between gap-2 rounded-xl px-4 py-3.5 print:break-inside-avoid print:gap-1 print:py-2 ${highlight ? 'bg-brand-700 text-white' : 'bg-brand-50'}`}
    >
      <dt className={highlight ? 'text-brand-100' : 'text-content-secondary'}>{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums whitespace-nowrap">{value}</dd>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  swatch,
}: Readonly<{ label: string; value: string; swatch?: string }>) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-line-subtle py-2 first:border-t-0 print:break-inside-avoid print:py-0.5">
      <dt>
        {swatch !== undefined && (
          <span aria-hidden="true" className={`mr-2 inline-block size-2.5 rounded-xs ${swatch}`} />
        )}
        {label}
      </dt>
      <dd className="shrink-0 text-right tabular-nums">{value}</dd>
    </div>
  );
}

interface Fact {
  label: string;
  value: string;
  strong?: boolean;
}

/** Faits courts en grille ; rien ne s'imprime quand aucun n'est renseigné. */
function FactSection({ title, facts }: Readonly<{ title: string; facts: (Fact | null)[] }>) {
  const shown = facts.filter((f) => f !== null);
  if (shown.length === 0) return null;
  return (
    <DocSection title={title}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 pt-1 @xl:grid-cols-4 print:grid-cols-5 print:gap-x-4 print:gap-y-1.5">
        {shown.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-xs text-content-muted">{f.label}</dt>
            <dd
              className={`wrap-break-word ${f.strong === true ? 'font-semibold text-brand-800' : 'font-medium'}`}
            >
              {f.value}
            </dd>
          </div>
        ))}
      </dl>
    </DocSection>
  );
}

/** Répartition de l'épargne ; omise si un montant est négatif ou s'il n'y a qu'une part. */
function SavingsBar({ parts }: Readonly<{ parts: { amount: number; color: string }[] }>) {
  const shown = parts.filter((p) => p.amount !== 0);
  if (shown.length < 2 || shown.some((p) => p.amount < 0)) return null;
  return (
    <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
      {shown.map((p) => (
        <div key={p.color} className={p.color} style={{ flexGrow: p.amount, flexBasis: 0 }} />
      ))}
    </div>
  );
}

/** Coordonnées de l'en-tête, une par ligne, séparées du nom par un filet. */
function Contact({ phone, email }: Readonly<{ phone: string; email: string }>) {
  const lines = [
    { Icon: Phone, value: phone },
    { Icon: Mail, value: email },
  ].filter((line) => line.value !== '');
  return (
    <ul className="space-y-1.5 border-l-2 border-brand-400 pl-4">
      {lines.map(({ Icon, value }) => (
        <li key={value} className="flex items-center gap-2.5">
          <Icon aria-hidden className="size-3.5 shrink-0 text-brand-200" />
          <span className="min-w-0 wrap-anywhere">{value}</span>
        </li>
      ))}
    </ul>
  );
}

const textFact = (label: string, value: string): Fact | null =>
  value.trim() === '' ? null : { label, value: value.trim() };

function useProfileFacts(s: BrokerSettings): (Fact | null)[] {
  const { t } = useTranslation('brokerSummary');
  const age = ageAt(s.birthDate, today());
  const experience = careerYears(s.careerSince);
  const contract = s.contract === '' ? '' : t(`profile.contract_${s.contract}`);
  const since = isRealDate(s.jobSince) && s.jobSince <= today() ? fmtMonthYear(s.jobSince) : '';
  const contractSince =
    since === '' ? contract : `${contract}, ${t('profile.since', { date: since })}`;
  return [
    textFact(t('profile.age'), age === null ? '' : t('profile.years_value', { count: age })),
    textFact(
      t('profile.family'),
      s.familyStatus === '' ? '' : t(`profile.family_${s.familyStatus}`),
    ),
    textFact(t('profile.children'), s.children),
    textFact(t('profile.first_time_buyer'), s.firstTimeBuyer ? t('profile.yes') : ''),
    textFact(t('profile.job'), s.job),
    textFact(t('profile.employer'), s.employer),
    contract === ''
      ? textFact(t('profile.in_post_since'), since)
      : textFact(t('profile.contract'), contractSince),
    textFact(
      t('profile.experience'),
      experience === null ? '' : t('profile.years_value', { count: experience }),
    ),
    textFact(t('profile.main_bank'), s.mainBank),
  ];
}

function useProjectFacts(s: BrokerSettings, p: ProjectComputation): (Fact | null)[] {
  const { t } = useTranslation('brokerSummary');
  const money = (label: string, amount: number | null, strong = false): Fact | null =>
    amount === null ? null : { label, value: fmtCurrency(amount), strong };
  const surface = parseAmount(s.projectSurface);
  const priceFact: Fact | null =
    p.price === null || p.priceMin === null
      ? money(t('project.price'), p.price)
      : {
          label: t('project.price'),
          value: t('project.price_range', { min: fmt(p.priceMin), max: fmt(p.price) }),
        };
  const hasExtras = (p.works ?? 0) + (p.notaryFees ?? 0) > 0;
  return [
    s.projectType === ''
      ? null
      : { label: t('project.type'), value: t(`project.type_${s.projectType}`) },
    textFact(t('project.location'), s.projectLocation),
    surface === null
      ? null
      : {
          label: t('project.surface_fact'),
          value: `${formatNumber(surface, { maximumFractionDigits: 1 })} m²`,
        },
    priceFact,
    money(t('project.works'), p.works),
    money(t('project.notary_fees'), p.notaryFees),
    money(t('project.total_cost'), hasExtras ? p.totalCost : null),
    money(t('project.down_payment'), p.downPayment),
    textFact(t('project.down_payment_source'), s.projectDownPaymentSource),
    money(t('project.loan_amount'), p.loanAmount, true),
    p.years === null || p.years === 0
      ? null
      : { label: t('project.duration'), value: t('project.duration_value', { count: p.years }) },
    textFact(t('project.timeline'), s.projectTimeline),
    money(t('project.savings_after'), p.savingsAfter, true),
  ];
}

export function BrokerDocument({
  name,
  summary,
  settings,
  computation: c,
  project,
}: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const uncategorized = t('settings.uncategorized');
  const taxYear = settings.taxYear.trim();
  const rfr = parseAmount(settings.taxRfr);
  const notes = settings.notes.trim();
  const capacity = settings.showSavingsCapacity ? savingsCapacity(summary, settings) : null;
  const phone = fmtPhone(settings.phone);
  const email = settings.email.trim();
  const profileFacts = useProfileFacts(settings);
  const projectFacts = useProjectFacts(settings, project);

  const incomeName = (row: IncomeRow): string => {
    if (row.line !== null) return lineName(row.line, uncategorized);
    if (row.source.type === 'payslip') return t('doc.salary_payslip');
    if (row.source.type === 'variable') return t('doc.salary_variable');
    return t('doc.salary_tax');
  };

  const sourceLabel = (row: IncomeRow): string => {
    if (row.source.type === 'payslip') return t('doc.source_payslip');
    if (row.source.type === 'variable')
      return t('doc.source_variable', {
        amount: fmtCurrency(row.source.annualGross),
        rate: fmtPercent(VARIABLE_NET_RATE),
      });
    if (row.source.type === 'tax') {
      return taxYear === ''
        ? t('doc.source_tax_no_year')
        : t('doc.source_tax', { year: row.source.year });
    }
    // Le prélèvement à la source est déjà déduit d'un salaire encaissé.
    return row.isSalary
      ? t('doc.source_cashed_salary', { count: row.source.months })
      : t('doc.source_cashed', { count: row.source.months });
  };

  return (
    <article aria-label={t('doc.title')} className={PAPER}>
      <PaperHeader
        eyebrow={t('doc.title')}
        title={name}
        details={t('doc.as_of', { date: fmtDate(today()) })}
        aside={phone === '' && email === '' ? undefined : <Contact phone={phone} email={email} />}
      />

      <FactSection title={t('profile.title')} facts={profileFacts} />
      <FactSection title={t('project.title')} facts={projectFacts} />

      <DocSection title={t('doc.summary_title')}>
        <dl className="grid gap-2.5 pt-1 @xl:grid-cols-3 print:grid-cols-3">
          <KeyFigure label={t('doc.sum_income')} value={fmtCurrency(c.incomeTotal)} />
          <KeyFigure label={t('doc.sum_commitments')} value={fmtCurrency(c.monthlyCommitments)} />
          <KeyFigure
            label={t('doc.sum_debt_ratio')}
            value={c.debtRatio === null ? t('doc.no_value') : fmtPercent(c.debtRatio)}
            highlight
          />
        </dl>
        <dl className="empty:hidden">
          {c.rentTotal > 0 && (
            <SummaryRow label={t('doc.sum_rent')} value={fmtCurrency(c.rentTotal)} />
          )}
          {c.otherEndingTotal > 0 && (
            <SummaryRow label={t('doc.sum_ending')} value={fmtCurrency(c.otherEndingTotal)} />
          )}
          {c.remainingIncome !== null && (
            <SummaryRow
              label={t('doc.sum_remaining_income')}
              value={fmtCurrency(c.remainingIncome)}
            />
          )}
          {c.affordablePayment !== null && (
            <SummaryRow
              label={t('doc.sum_affordable', { rate: fmtPercent(MAX_DEBT_RATIO) })}
              value={fmtCurrency(c.affordablePayment)}
            />
          )}
          {c.affordableWithoutVariable !== null && (
            <SummaryRow
              label={t('doc.sum_affordable_fixed')}
              value={fmtCurrency(c.affordableWithoutVariable)}
            />
          )}
          {capacity !== null && (
            <SummaryRow
              label={t('doc.sum_savings_capacity', { count: summary.months })}
              value={fmtCurrency(capacity)}
            />
          )}
        </dl>
      </DocSection>

      <DocSection title={t('doc.wealth_title')}>
        <div className="space-y-2 pt-1">
          <SavingsBar
            parts={[
              { amount: c.availableTotal, color: 'bg-brand-600' },
              { amount: c.homePurchaseTotal, color: 'bg-brand-400' },
              { amount: c.lockedTotal, color: 'bg-brand-200' },
            ]}
          />
          <dl>
            <SummaryRow
              label={t('doc.sum_available')}
              value={fmtCurrency(c.availableTotal)}
              swatch="bg-brand-600"
            />
            {c.homePurchase.length > 0 && (
              <SummaryRow
                label={t('doc.sum_home_purchase')}
                value={fmtCurrency(c.homePurchaseTotal)}
                swatch="bg-brand-400"
              />
            )}
            <SummaryRow
              label={t('doc.sum_locked')}
              value={fmtCurrency(c.lockedTotal)}
              swatch="bg-brand-200"
            />
            <SummaryRow label={t('doc.sum_savings')} value={fmtCurrency(c.savingsTotal)} />
            <SummaryRow
              label={t('doc.sum_remaining')}
              value={fmtCurrency(c.remainingPrincipalTotal)}
            />
            <div className="mt-1 flex items-baseline justify-between gap-4 rounded-md bg-brand-50 px-3 py-2.5 font-semibold text-brand-800 print:break-inside-avoid print:py-1.5">
              <dt>{t('doc.sum_net_worth')}</dt>
              <dd className="shrink-0 text-lg tabular-nums">{fmtCurrency(c.netWorth)}</dd>
            </div>
          </dl>
        </div>
      </DocSection>

      {notes !== '' && (
        <DocSection title={t('doc.notes_title')}>
          <p className="max-w-prose leading-relaxed whitespace-pre-wrap wrap-break-word">
            {settings.notes}
          </p>
        </DocSection>
      )}

      <footer className="border-t border-line pt-3 text-xs print:pt-2 text-content-muted">
        {t('doc.footer')}
      </footer>

      {/* Page 2 : le détail des chiffres de la synthèse. */}
      <div className="space-y-6 print:break-before-page print:space-y-4">
        <p aria-hidden="true" className="hidden justify-between text-content-muted print:flex">
          <span>{name}</span>
          <span>{t('doc.detail')}</span>
        </p>
        <DocSection title={t('doc.income_title')}>
          {c.incomeRows.length === 0 ? (
            <Muted>{t('doc.income_none')}</Muted>
          ) : (
            <Scroll>
              <table className="w-full">
                <tbody>
                  {c.incomeRows.map((row) => (
                    <tr key={row.id} className={PLAIN_ROW}>
                      <td className={TD}>{incomeName(row)}</td>
                      <td className={`${TD} text-content-muted`}>{sourceLabel(row)}</td>
                      <td className={TDR}>{fmtCurrency(row.monthly)}</td>
                    </tr>
                  ))}
                  <tr className={TOTAL_ROW}>
                    <td className={TD} colSpan={2}>
                      {t('doc.income_total')}
                    </td>
                    <td className={TDR}>{fmtCurrency(c.incomeTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </Scroll>
          )}
          {c.savingsPlanRows.map(({ line, annual }) => (
            <p key={line.subcategory_id ?? 0} className="text-content-muted">
              {t('doc.income_excluded', {
                name: lineName(line, uncategorized),
                amount: fmtCurrency(annual),
              })}
            </p>
          ))}
          <IncomeHistory rows={buildHistory(summary, settings)} jobSince={settings.jobSince} />
          {rfr !== null && (
            <p className="text-content-muted">
              {taxYear === ''
                ? t('doc.rfr', { amount: fmtCurrency(rfr) })
                : t('doc.rfr_year', { amount: fmtCurrency(rfr), year: taxYear })}
            </p>
          )}
        </DocSection>

        <DocSection title={t('doc.expense_title')}>
          {c.expenseRows.length === 0 ? (
            <Muted>{t('doc.expense_none')}</Muted>
          ) : (
            <Scroll>
              <table className="w-full">
                <tbody>
                  {c.expenseRows.map((row) => (
                    <tr key={row.line.subcategory_id ?? 0} className={PLAIN_ROW}>
                      <td className={TD}>
                        {lineName(row.line, uncategorized)}
                        {row.endsWithProject && (
                          <span className="text-content-muted"> ({t('doc.ends')})</span>
                        )}
                      </td>
                      <td className={`${TD} text-content-muted`}>
                        {t('doc.source_average', { count: row.months })}
                      </td>
                      <td className={TDR}>{fmtCurrency(row.monthly)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
          )}
        </DocSection>

        <DocSection title={t('doc.loans_title')}>
          {c.loanRows.length === 0 ? (
            <Muted>{t('doc.loans_none')}</Muted>
          ) : (
            <Scroll>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={TH}>{t('doc.col_loan')}</th>
                    <th className={THR}>{t('doc.col_remaining')}</th>
                    <th className={THR}>{t('doc.col_payment')}</th>
                    <th className={`${THR} ${WIDE}`}>{t('doc.col_insurance')}</th>
                    <th className={`${THR} ${WIDE}`}>{t('doc.col_rate')}</th>
                    <th className={`${THR} ${WIDE}`}>{t('doc.col_end')}</th>
                  </tr>
                </thead>
                <tbody>
                  {c.loanRows.map(({ loan, insurance }) => (
                    <tr key={loan.account_id} className={ROW}>
                      <td className={TD}>
                        {loan.name}
                        {loan.bank !== '' && (
                          <span className="text-content-muted"> · {loan.bank}</span>
                        )}
                        <span className={NARROW_DETAIL}>
                          {t('doc.col_rate')} {fmtPercent(loan.interest_rate)}
                        </span>
                        <span className={NARROW_DETAIL}>
                          {t('doc.col_end')} {fmtDate(loan.end_date)}
                        </span>
                        {insurance > 0 && (
                          <span className={NARROW_DETAIL}>
                            {t('doc.col_insurance')} {fmtCurrency(insurance)}
                          </span>
                        )}
                      </td>
                      <td className={TDR}>{fmtCurrency(loan.remaining_principal)}</td>
                      <td className={TDR}>{fmtCurrency(loan.monthly_payment)}</td>
                      <td className={`${TDR} ${WIDE}`}>
                        {insurance > 0 ? fmtCurrency(insurance) : t('doc.no_value')}
                      </td>
                      <td className={`${TDR} ${WIDE}`}>{fmtPercent(loan.interest_rate)}</td>
                      <td className={`${TDR} ${WIDE}`}>{fmtDate(loan.end_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
          )}
        </DocSection>

        <DocSection title={t('doc.savings_title')} splittable>
          {c.savings.length === 0 ? (
            <Muted>{t('doc.savings_none')}</Muted>
          ) : (
            <div className="space-y-3">
              <SavingsGroup
                title={t('doc.available')}
                rows={c.available}
                total={c.availableTotal}
                rates={settings.accountRates}
              />
              <SavingsGroup
                title={t('doc.home_purchase')}
                rows={c.homePurchase}
                total={c.homePurchaseTotal}
                rates={settings.accountRates}
              />
              <SavingsGroup
                title={t('doc.locked')}
                rows={c.locked}
                total={c.lockedTotal}
                rates={settings.accountRates}
              />
            </div>
          )}
        </DocSection>
      </div>
    </article>
  );
}
