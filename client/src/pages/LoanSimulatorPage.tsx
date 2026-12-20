import { ArrowLeft, Eraser, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Alert, Button, Card, ConfirmModal, DecimalInput, FormGroup } from '@/components/ui';
import { useBrokerSummary } from '@/features/broker-summary/hooks/useBrokerSummary';
import {
  computeBrokerSummary,
  MAX_DEBT_RATIO,
  withDefaultExpenses,
} from '@/features/broker-summary/lib/calc';
import { computeProject, type ProjectComputation } from '@/features/broker-summary/lib/project';
import { loadSettings } from '@/features/broker-summary/lib/settings';
import { OfferCard } from '@/features/loan-simulator/components/OfferCard';
import { useLoanSimulation } from '@/features/loan-simulator/hooks/useLoanSimulation';
import {
  computeBorrowable,
  computeOffer,
  type Finances,
  lowestIndex,
  MAX_OFFERS,
} from '@/features/loan-simulator/lib/simulation';
import { useMe } from '@/hooks/useAuth';
import { parseOptionalAmount } from '@/lib/amountInput';
import { fmtAmount, fmtCurrency, fmtPercent } from '@/lib/format';

function AmountHint({ project }: Readonly<{ project: ProjectComputation }>) {
  const { t } = useTranslation('loanSimulator');
  if (project.price === null) return t('amount.hint');
  if (project.loanAmount === null) return t('amount.no_down_payment');
  if (project.loanAmount === 0) return t('amount.nothing_to_borrow');
  return t('amount.from_project', { amount: fmtCurrency(project.loanAmount) });
}

function AffordablePayment({ amount }: Readonly<{ amount: number }>) {
  const { t } = useTranslation('loanSimulator');
  const max = fmtPercent(MAX_DEBT_RATIO);
  return (
    <p className="mt-3 text-sm text-content-secondary">
      {amount === 0
        ? t('amount.no_margin', { max })
        : t('amount.affordable', { max, amount: fmtCurrency(amount) })}
    </p>
  );
}

function LoanSimulatorContent({ userId }: Readonly<{ userId: number }>) {
  const { t } = useTranslation('loanSimulator');
  const { simulation, isPersisted, setAmount, updateOffer, duplicateLast, removeOffer, reset } =
    useLoanSimulation(userId);
  const [confirmClear, setConfirmClear] = useState(false);
  const { data: summary, isError } = useBrokerSummary();
  const [settings] = useState(() => loadSettings(userId));
  // L'épargne n'intervient ni dans le montant à emprunter ni dans la durée.
  const project = computeProject(settings, { availableTotal: 0, homePurchaseTotal: 0 });

  const finances = useMemo<Finances | null>(() => {
    if (summary === undefined) return null;
    const c = computeBrokerSummary(summary, withDefaultExpenses(settings, summary), []);
    if (c.affordablePayment === null) return null;
    return {
      income: c.incomeTotal,
      commitments: c.monthlyCommitments,
      affordablePayment: c.affordablePayment,
    };
  }, [summary, settings]);

  const amount = parseOptionalAmount(simulation.amount) ?? project.loanAmount;
  const { offers } = simulation;
  const results = offers.map((o) => computeOffer(o, amount, project.years, finances));
  const lowestPayment = lowestIndex(results.map((r) => r?.payment ?? null));
  const lowestCost = lowestIndex(results.map((r) => r?.totalCost ?? null));

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <Link
          to="/reports/summary"
          className="inline-flex items-center gap-1.5 text-sm text-content-muted hover:text-content transition-colors"
        >
          <ArrowLeft size={14} />
          {t('page.back')}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl tracking-tight">{t('page.title')}</h2>
            <p className="text-sm text-content-subtle mt-0.5">{t('page.subtitle')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setConfirmClear(true)}>
              <Eraser size={14} className="mr-1.5" />
              {t('page.clear')}
            </Button>
            {offers.length < MAX_OFFERS && (
              <Button variant="primary" onClick={duplicateLast}>
                <Plus size={14} className="mr-1.5" />
                {t('page.add_offer')}
              </Button>
            )}
          </div>
        </div>
        <p className="text-xs text-content-muted">{t('page.local_only')}</p>
      </div>

      {!isPersisted && <Alert variant="warning">{t('page.not_persisted')}</Alert>}
      {isError && <Alert variant="error">{t('page.load_error')}</Alert>}
      {summary !== undefined && finances === null && (
        <Alert variant="info">
          {t('page.no_income')}{' '}
          <Link to="/reports/summary" className="underline">
            {t('page.no_income_link')}
          </Link>
        </Alert>
      )}

      <Card>
        <div className="max-w-xs">
          <FormGroup label={t('amount.label')} htmlFor="simulator-amount">
            <DecimalInput
              id="simulator-amount"
              aria-describedby="simulator-amount-hint"
              value={simulation.amount}
              placeholder={project.loanAmount ? fmtAmount(project.loanAmount) : undefined}
              onChange={(e) => setAmount(e.target.value)}
            />
          </FormGroup>
        </div>
        <p id="simulator-amount-hint" className="mt-2 text-xs text-content-muted">
          <AmountHint project={project} />
        </p>
        {finances !== null && <AffordablePayment amount={finances.affordablePayment} />}
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
        {offers.map((offer, i) => (
          <OfferCard
            key={offer.id}
            offer={offer}
            fallbackName={t('offer.default_name', { n: i + 1 })}
            defaultYears={project.years}
            result={results[i]}
            borrowable={computeBorrowable(offer, project.years, finances)}
            isLowestPayment={lowestPayment === i}
            isLowestCost={lowestCost === i}
            onChange={(field, value) => updateOffer(offer.id, field, value)}
            onRemove={offers.length > 1 ? () => removeOffer(offer.id) : undefined}
          />
        ))}
      </div>

      <div className="space-y-1 text-xs text-content-muted">
        <p>{t('notes.insurance')}</p>
        <p>{t('notes.fees')}</p>
        <p>{t('notes.estimate')}</p>
      </div>

      {confirmClear && (
        <ConfirmModal
          title={t('page.clear_title')}
          body={t('page.clear_body')}
          onConfirm={() => {
            reset();
            setConfirmClear(false);
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
}

export default function LoanSimulatorPage() {
  const { data: me } = useMe();
  if (!me) return null;
  // La clé isole la simulation d'un compte à l'autre.
  return <LoanSimulatorContent key={me.id} userId={me.id} />;
}
