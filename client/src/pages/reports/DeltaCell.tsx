import { useTranslation } from 'react-i18next';

import { fmt } from '@/lib/format';

/** Montant arrondi avec son signe ; évite « -0 € » et « +0 € ». */
export function signed(value: number): string {
  const rounded = Math.round(value) + 0;
  return rounded > 0 ? `+${fmt(rounded)}` : fmt(rounded);
}

export function signColor(value: number, positiveIsGood = true): string {
  const rounded = Math.round(value);
  if (rounded === 0) return 'text-content-muted';
  return rounded > 0 === positiveIsGood ? 'text-success' : 'text-danger';
}

/** L'écart n'a de sens qu'entre exactement deux années. */
function hasDelta(yearCount: number): boolean {
  return yearCount === 2;
}

/** En-tête de la colonne de DeltaCell. */
export function DeltaHeader({ yearCount }: Readonly<{ yearCount: number }>) {
  const { t } = useTranslation('reports');
  if (!hasDelta(yearCount)) return null;
  return (
    <th scope="col" className="font-medium pb-2 pl-4 text-right">
      {t('col_delta')}
    </th>
  );
}

interface DeltaCellProps {
  /** Une valeur par année affichée, année principale en premier. */
  values: (number | undefined)[];
  positiveIsGood?: boolean;
}

/** Écart entre les deux années affichées ; absent s'il n'y en a pas exactement deux. */
export function DeltaCell({ values, positiveIsGood = true }: Readonly<DeltaCellProps>) {
  if (!hasDelta(values.length)) return null;
  const [main, compared] = values;
  if (main === undefined || compared === undefined) {
    return <td className="py-2 pl-4 text-right text-content-faint">—</td>;
  }
  const delta = main - compared;
  return (
    <td
      className={`py-2 pl-4 text-right tabular-nums font-medium ${signColor(delta, positiveIsGood)}`}
    >
      {signed(delta)}
    </td>
  );
}
