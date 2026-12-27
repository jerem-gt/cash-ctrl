import type { Account, BrokerSummary } from '@cashctrl/types';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { fmt, fmtCurrency, fmtDate, fmtMonthYear, fmtPercent } from '@/lib/format';

import {
  type BrokerComputation,
  groupPlainAccounts,
  type IncomeRow,
  isHomeSavingsPlan,
  lineName,
  parseAmount,
  type SavingsRow,
  VARIABLE_NET_RATE,
} from '../lib/calc';
import { incomeName } from '../lib/labels';
import type { ProjectComputation } from '../lib/project';
import type { BrokerSettings } from '../lib/settings';
import { buildHistory, type HistoryRow, prorataStart } from '../lib/track-record';
import { DocSection, PAPER } from './Paper';
import { SummarySheet } from './SummarySheet';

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
        <table className="w-full @max-xl:text-xs @max-xl:[&_td]:pl-2 @max-xl:[&_thead_th]:pl-2">
          <caption className="pb-1 text-left font-semibold text-content">
            {t('history.title')}
          </caption>
          <thead>
            <tr>
              <td />
              {rows.map((r) => (
                <th key={r.year} scope="col" className={`${THR} tabular-nums`}>
                  {r.year}
                  {r.isProrated && (
                    <span className="block text-xs font-normal @xl:inline print:inline">
                      {' '}
                      ({t('history.prorated').toLowerCase()})
                    </span>
                  )}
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
  if (rows.length === 1) {
    const [{ account, amount }] = rows;
    const details = [account.bank, account.type, detailOf(account)].filter(Boolean).join(' · ');
    return (
      <div className="pt-1 print:break-inside-avoid">
        <h4 className="font-semibold text-content">{title}</h4>
        <p className="flex items-baseline justify-between gap-4 py-2 print:py-1">
          <span className="min-w-0">
            {account.name}
            {details !== '' && <span className="text-content-muted"> · {details}</span>}
          </span>
          <span className="shrink-0 tabular-nums">{fmtCurrency(amount)}</span>
        </p>
      </div>
    );
  }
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
      <SummarySheet
        name={name}
        summary={summary}
        settings={settings}
        computation={c}
        project={project}
      />

      {/* Page 2 : le détail des chiffres de la synthèse. */}
      <div className="space-y-6 print:break-before-page print:space-y-3">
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
                      <td className={TD}>{incomeName(t, row)}</td>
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
