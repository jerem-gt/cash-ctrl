import type { BrokerSummary } from '@cashctrl/types';
import { Mail, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { today } from '@/lib/dateUtils';
import { fmt, fmtDate, fmtMonthYear, fmtPercent, fmtPhone } from '@/lib/format';

import { type BrokerComputation, MAX_DEBT_RATIO, parseAmount } from '../lib/calc';
import { incomeName, loanTerms, priceLabel, profileLines, projectDescription } from '../lib/labels';
import { computeAfterPurchase, type ProjectComputation } from '../lib/project';
import type { BrokerSettings } from '../lib/settings';
import { buildHistory, prorataStart, savingsCapacity } from '../lib/track-record';
import { DocSection, PaperHeader } from './Paper';

interface Props {
  name: string;
  summary: BrokerSummary;
  settings: BrokerSettings;
  computation: BrokerComputation;
  project: ProjectComputation;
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

function Header({ name, settings }: Readonly<{ name: string; settings: BrokerSettings }>) {
  const { t } = useTranslation('brokerSummary');
  const { main, secondary } = profileLines(t, settings);
  const phone = fmtPhone(settings.phone);
  const email = settings.email.trim();
  return (
    <PaperHeader
      eyebrow={`${t('doc.title')} · ${t('doc.as_of', { date: fmtDate(today()) })}`}
      title={name}
      details={main === '' ? undefined : main}
      note={secondary === '' ? undefined : secondary}
      aside={phone === '' && email === '' ? undefined : <Contact phone={phone} email={email} />}
    />
  );
}

interface Line {
  label: string;
  value: string;
}

/** Une colonne du plan : ses montants puis leur total. */
function PlanColumn({
  title,
  lines,
  total,
}: Readonly<{ title: string; lines: Line[]; total: number }>) {
  const { t } = useTranslation('brokerSummary');
  return (
    <div className="min-w-0">
      <h4 className="pb-1 font-semibold text-content">{title}</h4>
      <dl>
        {lines.map(({ label, value }) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 border-t border-line-subtle py-1.5 print:py-0.5"
          >
            <dt className="min-w-0 wrap-break-word">{label}</dt>
            <dd className="shrink-0 tabular-nums">{value}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t-2 border-brand-200 py-1.5 font-semibold text-brand-800 print:py-0.5">
          <dt>{t('plan.total')}</dt>
          <dd className="shrink-0 text-lg tabular-nums print:text-base">{fmt(total)}</dd>
        </div>
      </dl>
    </div>
  );
}

function FundingBar({ downPayment, loan }: Readonly<{ downPayment: number; loan: number }>) {
  const { t } = useTranslation('brokerSummary');
  const total = downPayment + loan;
  if (total <= 0) return null;
  const share = Math.round((downPayment / total) * 100) / 100;
  const parts = [
    { label: t('project.down_payment'), share, amount: downPayment, color: 'bg-brand-600' },
    { label: t('plan.loan'), share: 1 - share, amount: loan, color: 'bg-brand-200' },
  ];
  return (
    <div className="space-y-1">
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {parts
          .filter((p) => p.amount > 0)
          .map((p) => (
            <div key={p.color} className={p.color} style={{ flexGrow: p.amount, flexBasis: 0 }} />
          ))}
      </div>
      <ul className="flex flex-wrap justify-between gap-x-4 text-xs text-content-muted">
        {parts.map((p) => (
          <li key={p.color} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-2.5 rounded-xs ${p.color}`} />
            {`${p.label} ${fmtPercent(p.share)}`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FundingPlan({
  settings,
  project: p,
}: Readonly<{ settings: BrokerSettings; project: ProjectComputation }>) {
  const { t } = useTranslation('brokerSummary');
  if (p.totalCost === null || p.downPayment === null || p.loanAmount === null) return null;
  const description = projectDescription(t, settings);
  const cost: Line[] = [{ label: t('project.price'), value: priceLabel(t, p) }];
  if (p.works !== null) cost.push({ label: t('project.works'), value: fmt(p.works) });
  if (p.notaryFees !== null) {
    cost.push({ label: t('project.notary_fees'), value: fmt(p.notaryFees) });
  }
  const source = settings.projectDownPaymentSource.trim();
  const terms = loanTerms(t, settings, p.years);
  const funding: Line[] = [
    {
      label: [t('project.down_payment'), source].filter(Boolean).join(' · '),
      value: fmt(p.downPayment),
    },
    { label: [t('plan.loan'), terms].filter(Boolean).join(' · '), value: fmt(p.loanAmount) },
  ];
  return (
    <DocSection title={t('plan.title')} aside={description === '' ? undefined : description}>
      <div className="grid gap-x-8 gap-y-3 @xl:grid-cols-2 print:grid-cols-2">
        <PlanColumn title={t('plan.cost')} lines={cost} total={p.totalCost} />
        <PlanColumn
          title={t('plan.funded_by')}
          lines={funding}
          total={p.downPayment + p.loanAmount}
        />
      </div>
      <FundingBar downPayment={p.downPayment} loan={p.loanAmount} />
    </DocSection>
  );
}

interface Row {
  label: string;
  today: string;
  after: string;
  detail?: string;
  highlight?: boolean;
}

const CELL = 'py-1.5 px-2 text-right align-baseline tabular-nums whitespace-nowrap print:py-0.5';
const HEAD = 'px-2 pb-1 text-right font-medium text-content-muted align-bottom';

function Budget({ summary, settings, computation: c, project }: Readonly<Omit<Props, 'name'>>) {
  const { t } = useTranslation('brokerSummary');
  const after = computeAfterPurchase(settings, project, c);
  const none = t('doc.no_value');
  const money = (v: number | null) => (v === null ? none : fmt(v));
  const percent = (v: number | null) => (v === null ? none : fmtPercent(v));
  const rows: Row[] = [
    {
      label: t('doc.sum_income'),
      today: fmt(c.incomeTotal),
      after: fmt(c.incomeTotal),
    },
  ];
  if (c.endingTotal > 0) {
    // Le loyer n'est nommé que s'il fait partie des charges qui s'arrêtent.
    const hasRent = c.endingTotal > c.otherEndingTotal;
    rows.push({
      label: hasRent ? t('now.ending_rent') : t('now.ending'),
      today: fmt(c.endingTotal),
      after: none,
    });
  }
  let newLoan: string | undefined;
  if (after?.payment) {
    const amount = fmt(after.payment);
    newLoan =
      parseAmount(settings.projectInsuranceRate) === null
        ? t('now.new_loan_uninsured', { amount })
        : t('now.new_loan', { amount });
  }
  rows.push(
    {
      label: t('doc.sum_commitments'),
      today: fmt(c.monthlyCommitments),
      after: money(after?.commitments ?? null),
      detail: newLoan,
    },
    {
      label: t('doc.sum_debt_ratio'),
      today: percent(c.debtRatio),
      after: percent(after?.debtRatio ?? null),
      highlight: true,
    },
    {
      label: t('doc.sum_remaining_income'),
      today: money(c.remainingIncome),
      after: money(after?.remainingIncome ?? null),
    },
    {
      label: t('doc.sum_savings'),
      today: fmt(c.savingsTotal),
      after: money(after?.savings ?? null),
      highlight: true,
    },
  );

  const capacity = settings.showSavingsCapacity ? savingsCapacity(summary, settings) : null;
  const extras = [
    {
      label: t('doc.sum_affordable', { rate: fmtPercent(MAX_DEBT_RATIO) }),
      value: c.affordablePayment,
    },
    { label: t('doc.sum_affordable_fixed'), value: c.affordableWithoutVariable },
    { label: t('doc.sum_savings_capacity', { count: summary.months }), value: capacity },
    { label: t('doc.sum_net_worth'), value: c.netWorth },
  ].filter((e): e is { label: string; value: number } => e.value !== null);

  return (
    <DocSection title={after === null ? t('now.title_today') : t('now.title')}>
      <table className="w-full @max-xl:text-xs">
        <thead>
          <tr>
            <td />
            <th scope="col" className={HEAD}>
              {t('now.today')}
            </th>
            {after !== null && (
              <th scope="col" className={`${HEAD} rounded-t-md bg-brand-50 pt-1`}>
                {t('now.after')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const size = r.highlight ? 'text-base font-semibold text-brand-800' : '';
            return (
              <tr key={r.label} className="border-t border-line-subtle print:break-inside-avoid">
                <th
                  scope="row"
                  className={`py-1.5 pr-2 text-left align-baseline print:py-0.5 ${r.highlight ? 'font-semibold' : 'font-normal'}`}
                >
                  {r.label}
                </th>
                <td className={`${CELL} ${size}`}>{r.today}</td>
                {after !== null && (
                  <td className={`${CELL} ${size} bg-brand-50`}>
                    {r.after}
                    {r.detail !== undefined && (
                      <span className="block text-xs font-normal whitespace-normal text-content-muted">
                        {r.detail}
                      </span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-content-muted">
        {extras.map((e) => (
          <div key={e.label} className="flex flex-wrap gap-x-1.5">
            <dt>{e.label}</dt>
            <dd className="font-semibold text-content tabular-nums">{fmt(e.value)}</dd>
          </div>
        ))}
      </dl>
    </DocSection>
  );
}

/** Revenus, variable et revenu fiscal en quelques phrases ; le détail est en page 2. */
function Revenue({
  summary,
  settings,
  computation: c,
}: Readonly<Pick<Props, 'summary' | 'settings' | 'computation'>>) {
  const { t } = useTranslation('brokerSummary');
  const history = buildHistory(summary, settings);
  const rfr = parseAmount(settings.taxRfr);
  const taxYear = settings.taxYear.trim();
  const sentences: string[] = [];
  // Le variable se lit par année ci-dessous ; sa mensualisation et l'épargne salariale restent en page 2.
  const monthlyRows = c.incomeRows.filter((r) => r.source.type !== 'variable');
  if (monthlyRows.length > 0) {
    const lines = monthlyRows.map((r) => `${incomeName(t, r)} ${fmt(r.monthly)}`).join(', ');
    sentences.push(t('revenue.monthly', { lines }));
  }
  const values = history.flatMap((row) => {
    if (row.variable === null) return [];
    const args = { amount: fmt(row.variable), year: row.year };
    return [row.isProrated ? t('revenue.value_prorated', args) : t('revenue.value', args)];
  });
  if (values.length > 0) {
    sentences.push(
      t('revenue.history', { label: t('history.variable'), values: values.join(', ') }),
    );
  }
  if (history.some((r) => r.isProrated)) {
    const start = prorataStart(history, settings.jobSince);
    sentences.push(
      start === ''
        ? t('history.prorated_note')
        : t('history.prorated_note_since', { date: fmtMonthYear(start) }),
    );
  }
  if (rfr !== null) {
    const amount = fmt(rfr);
    sentences.push(
      taxYear === '' ? t('doc.rfr', { amount }) : t('doc.rfr_year', { amount, year: taxYear }),
    );
  }
  if (sentences.length === 0) return null;
  return (
    <DocSection title={t('revenue.title')}>
      <p className="leading-relaxed">
        {sentences.map((sentence) => (
          <span key={sentence}>{sentence} </span>
        ))}
      </p>
    </DocSection>
  );
}

/** Page 1 : ce que le courtier doit voir d'abord. */
export function SummarySheet({ name, summary, settings, computation, project }: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  return (
    <>
      <Header name={name} settings={settings} />
      <FundingPlan settings={settings} project={project} />
      <Budget summary={summary} settings={settings} computation={computation} project={project} />
      <Revenue summary={summary} settings={settings} computation={computation} />
      {settings.notes.trim() !== '' && (
        <DocSection title={t('doc.notes_title')}>
          <p className="max-w-prose leading-relaxed whitespace-pre-wrap wrap-break-word">
            {settings.notes}
          </p>
        </DocSection>
      )}
      <footer className="border-t border-line pt-3 text-xs print:pt-2 text-content-muted">
        {t('doc.footer')}
      </footer>
    </>
  );
}
