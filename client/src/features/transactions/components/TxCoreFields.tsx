import type { Account, Subcategory } from '@cashctrl/types';
import { type Ref, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DecimalInput, FormGroup, Input, Select } from '@/components/ui';
import { AccountSelect } from '@/features/accounts/components/AccountSelect';
import { TransferAccountsRow } from '@/features/transactions/components/TransferAccountsRow';
import { useMatchCategorizationRule } from '@/hooks/useCategorizationRules';
import { fmtCurrency } from '@/lib/format';
import { addEuros } from '@/lib/money';
import { transferLabel } from '@/lib/transfer-label';

export interface TxCoreState {
  type: 'income' | 'expense';
  amount: string;
  description: string;
  category_id: string;
  subcategory_id: string;
  account_id: string;
  to_account_id: string;
  payment_method_id: string;
}

interface Props {
  value: TxCoreState;
  onChange: (patch: Partial<TxCoreState>) => void;
  accounts: Account[];
  logoMap: Record<string, string | null>;
  categories: { id: number; name: string; subcategories: Subcategory[] }[];
  paymentMethods: { id: number; name: string; icon: string }[];
  isTransfer: boolean;
  /** Si fourni : sélecteur de compte masqué (transaction) ou verrouillé (transfert). */
  fixedAccountId?: number;
  /** Masque les sélecteurs catégorie/sous-catégorie (mode ventilation). */
  hideCategories?: boolean;
  fieldErrors?: Set<string>;
  amountRef?: Ref<HTMLInputElement>;
  /** Affiche le champ « Nouveau solde » qui calcule le montant depuis le solde du compte. */
  showNewBalance?: boolean;
}

// Comptes dont la valeur réelle est dans les supports ou les lignes, pas dans le solde.
const VALUED_ELSEWHERE = new Set(['investment', 'life_insurance', 'per']);

// Solde du compte après la transaction saisie, '' si le montant n'est pas un nombre.
function balanceAfter(amount: string, type: TxCoreState['type'], balance: number): string {
  const n = Number.parseFloat(amount);
  if (Number.isNaN(n)) return '';
  return addEuros(balance, type === 'income' ? n : -n).toFixed(2);
}

// Montant et type qui mènent du solde actuel au nouveau solde saisi ; type inchangé si écart nul.
function fromNewBalance(newBalance: string, balance: number): Partial<TxCoreState> {
  const n = Number.parseFloat(newBalance);
  if (Number.isNaN(n)) return { amount: '' };
  const delta = addEuros(n, -balance);
  const amount = Math.abs(delta).toFixed(2);
  if (delta === 0) return { amount };
  return { type: delta > 0 ? 'income' : 'expense', amount };
}

// Délai sans frappe avant d'appliquer le type déduit du nouveau solde (évite le clignotement).
const TYPE_DELAY_MS = 400;

export function TxCoreFields({
  value,
  onChange,
  accounts,
  logoMap,
  categories,
  paymentMethods,
  isTransfer,
  fixedAccountId,
  hideCategories,
  fieldErrors,
  amountRef,
  showNewBalance = false,
}: Readonly<Props>) {
  const { t } = useTranslation('transactions');
  const [newBalanceDraft, setNewBalanceDraft] = useState<string | null>(null);
  const pendingTypeRef = useRef<{
    type: TxCoreState['type'];
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  useEffect(() => () => clearTimeout(pendingTypeRef.current?.timer), []);

  const flushPendingType = () => {
    const pending = pendingTypeRef.current;
    if (pending === null) return;
    clearTimeout(pending.timer);
    pendingTypeRef.current = null;
    onChange({ type: pending.type });
  };
  const { data: matchedRule } = useMatchCategorizationRule(isTransfer ? '' : value.description);

  const matchedSubcategory = matchedRule
    ? categories
        .flatMap((c) => c.subcategories.map((s) => ({ cat: c, sub: s })))
        .find(({ sub }) => sub.id === matchedRule.subcategory_id)
    : undefined;

  const suggestionAlreadyApplied =
    matchedRule !== null &&
    matchedRule !== undefined &&
    value.subcategory_id === String(matchedRule.subcategory_id);

  const applyRule = () => {
    if (!matchedSubcategory) return;
    onChange({
      category_id: String(matchedSubcategory.cat.id),
      subcategory_id: String(matchedSubcategory.sub.id),
    });
  };

  const sourceAccount =
    fixedAccountId == null || isTransfer
      ? accounts.find((a) => String(a.id) === value.account_id)
      : accounts.find((a) => a.id === fixedAccountId);

  const newBalanceAccount =
    showNewBalance &&
    !isTransfer &&
    !hideCategories &&
    !VALUED_ELSEWHERE.has(sourceAccount?.envelope_type ?? '')
      ? sourceAccount
      : undefined;
  const newBalance = newBalanceAccount
    ? (newBalanceDraft ?? balanceAfter(value.amount, value.type, newBalanceAccount.balance))
    : '';

  const handleSourceChange = (v: string) => {
    if (isTransfer) {
      const newSource = accounts.find((a) => String(a.id) === v);
      const dest = accounts.find((a) => String(a.id) === value.to_account_id);
      onChange({
        account_id: v,
        to_account_id: value.to_account_id === v ? '' : value.to_account_id,
        description: transferLabel(newSource, dest && String(dest.id) !== v ? dest : undefined),
      });
    } else {
      onChange({ account_id: v });
    }
  };

  const handleDestChange = (v: string) => {
    const dest = accounts.find((a) => String(a.id) === v);
    onChange({
      to_account_id: v,
      description: transferLabel(sourceAccount, dest),
    });
  };

  return (
    <>
      {/* Ligne 1 : type (masqué transfert) + montant + description */}
      <div className="flex gap-3 flex-wrap">
        {!isTransfer && (
          <FormGroup label={t('tx_core.type_label')}>
            <Select
              value={value.type}
              onChange={(e) => onChange({ type: e.target.value as 'income' | 'expense' })}
            >
              <option value="expense">{t('tx_core.expense')}</option>
              <option value="income">{t('tx_core.income')}</option>
            </Select>
          </FormGroup>
        )}
        <FormGroup label={t('tx_core.amount')}>
          <DecimalInput
            ref={amountRef}
            value={value.amount}
            onChange={(e) => onChange({ amount: e.target.value })}
            placeholder="0,00"
            error={fieldErrors?.has('amount')}
          />
        </FormGroup>
        {newBalanceAccount && (
          <FormGroup label={t('tx_core.new_balance')} htmlFor="tx-new-balance">
            <DecimalInput
              id="tx-new-balance"
              allowNegative
              value={newBalance}
              onChange={(e) => {
                setNewBalanceDraft(e.target.value);
                const { type, ...patch } = fromNewBalance(
                  e.target.value,
                  newBalanceAccount.balance,
                );
                onChange(patch);
                clearTimeout(pendingTypeRef.current?.timer);
                pendingTypeRef.current =
                  type === undefined
                    ? null
                    : { type, timer: globalThis.setTimeout(flushPendingType, TYPE_DELAY_MS) };
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') flushPendingType();
              }}
              onBlur={() => {
                flushPendingType();
                setNewBalanceDraft(null);
              }}
            />
            <p className="text-[10px] text-content-subtle mt-1">
              {t('tx_core.current_balance', { value: fmtCurrency(newBalanceAccount.balance) })}
            </p>
          </FormGroup>
        )}
        <FormGroup label={t('tx_core.description')} className="min-w-48">
          <Input
            type="text"
            value={value.description}
            onChange={(e) => onChange({ description: e.target.value })}
            placeholder={isTransfer ? `${sourceAccount?.name ?? ''} → …` : 'Ex : Courses Leclerc'}
            error={fieldErrors?.has('description')}
          />
        </FormGroup>
      </div>

      {/* Ligne 2 : catégorie (masquée transfert) + compte(s) + moyen de paiement (masqué transfert) */}
      <div className="grid grid-cols-2 gap-3">
        {!isTransfer && !hideCategories && (
          <>
            <FormGroup label={t('tx_core.category')}>
              <Select
                id="category-select"
                value={value.category_id}
                onChange={(e) => onChange({ category_id: e.target.value, subcategory_id: '' })}
                error={fieldErrors?.has('category_id')}
              >
                <option value="">{t('tx_core.choose')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FormGroup>
            <FormGroup label={t('tx_core.subcategory')}>
              <Select
                disabled={!value.category_id} // Désactivé si aucune catégorie n'est choisie
                id="subcategory-select"
                className="disabled:opacity-50 disabled:cursor-not-allowed"
                value={value.subcategory_id}
                onChange={(e) => onChange({ subcategory_id: e.target.value })}
                error={fieldErrors?.has('subcategory_id')}
              >
                <option value="">{t('tx_core.choose')}</option>
                {categories
                  .find((c) => String(c.id) === String(value.category_id))
                  ?.subcategories?.map((sub) => (
                    <option key={sub.id} value={String(sub.id)}>
                      {sub.name}
                    </option>
                  ))}
              </Select>
            </FormGroup>
          </>
        )}
        {!isTransfer && !hideCategories && matchedSubcategory && !suggestionAlreadyApplied && (
          <div className="col-span-2 flex items-center gap-2 text-xs text-content-muted">
            <span>{t('categorization_suggestion.label')}</span>
            <button
              type="button"
              onClick={applyRule}
              className="text-brand-500 hover:text-brand-600 font-medium hover:underline transition-colors"
            >
              {matchedSubcategory.cat.name} › {matchedSubcategory.sub.name}
            </button>
            <span className="text-content-faint">— {t('categorization_suggestion.apply')}</span>
          </div>
        )}
        {isTransfer && (
          <TransferAccountsRow
            value={value}
            onChange={onChange}
            accounts={accounts}
            logoMap={logoMap}
            lockedAccountId={fixedAccountId}
            fieldErrors={fieldErrors}
            onSourceChange={handleSourceChange}
            onDestChange={handleDestChange}
            className="col-span-2"
          />
        )}
        {!isTransfer && fixedAccountId == null && (
          <FormGroup label={t('tx_core.account')}>
            <AccountSelect
              id="source-account-select"
              value={value.account_id}
              onChange={handleSourceChange}
              accounts={accounts}
              logoMap={logoMap}
              error={fieldErrors?.has('account_id')}
            />
          </FormGroup>
        )}
        {!isTransfer && (
          <FormGroup label={t('tx_core.payment_method')}>
            <Select
              id="payment-method-select"
              value={value.payment_method_id}
              onChange={(e) => onChange({ payment_method_id: e.target.value })}
              error={fieldErrors?.has('payment_method_id')}
            >
              <option value="">{t('tx_core.choose')}</option>
              {paymentMethods
                .filter((m) => m.name !== 'Transfert')
                .map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.icon} {m.name}
                  </option>
                ))}
            </Select>
          </FormGroup>
        )}
      </div>
    </>
  );
}
