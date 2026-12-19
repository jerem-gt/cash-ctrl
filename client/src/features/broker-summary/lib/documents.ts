import type { BrokerComputation } from './calc';

export type DocumentKey =
  | 'identity'
  | 'payslips'
  | 'tax'
  | 'statements'
  | 'savings'
  | 'loan_schedules'
  | 'address'
  | 'employment'
  | 'other_income'
  | 'loan_offers'
  | 'rent'
  | 'housing'
  | 'family'
  | 'project';

export interface RequiredDocuments {
  firstMeeting: DocumentKey[];
  fullFile: DocumentKey[];
}

type Facts = Pick<BrokerComputation, 'incomeRows' | 'expenseRows' | 'loanRows' | 'savings'>;

/** Justificatifs déduits du contenu ; ce que l'app ignore (famille, logement) reste listé. */
export function requiredDocuments(c: Facts): RequiredDocuments {
  // Aucun revenu retenu : le salariat est inconnu, on garde les pièces du cas courant.
  const salaried = c.incomeRows.length === 0 || c.incomeRows.some((r) => r.isSalary);
  const otherIncome = c.incomeRows.some((r) => !r.isSalary);
  const hasLoans = c.loanRows.length > 0;
  const hasSavings = c.savings.some(
    (r) => r.account.envelope_type !== null || r.kind !== 'available',
  );
  const hasEndingExpense = c.expenseRows.some((r) => r.endsWithProject);

  const keep = (entries: [DocumentKey, boolean][]) =>
    entries.filter(([, needed]) => needed).map(([key]) => key);

  return {
    firstMeeting: keep([
      ['identity', true],
      ['payslips', salaried],
      ['tax', true],
      ['statements', true],
      ['savings', hasSavings],
      ['loan_schedules', hasLoans],
    ]),
    fullFile: keep([
      ['address', true],
      ['employment', salaried],
      ['other_income', otherIncome],
      ['loan_offers', hasLoans],
      ['rent', hasEndingExpense],
      ['housing', !hasEndingExpense],
      ['family', true],
      ['project', true],
    ]),
  };
}
