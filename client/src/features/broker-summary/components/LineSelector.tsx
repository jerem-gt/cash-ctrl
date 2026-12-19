import type { BrokerSummaryLine } from '@cashctrl/types';
import { useTranslation } from 'react-i18next';

import { fmtCurrency } from '@/lib/format';

import { lineKey, lineName, monthlyAverage } from '../lib/calc';

interface Props {
  lines: BrokerSummaryLine[];
  months: number;
  selected: number[];
  flagged: number[];
  /** Absent : l'indicateur ne s'affiche pas. */
  flagLabel?: string;
  flagAria: (name: string) => string;
  /** Lignes dont l'indicateur se coche d'office à la sélection. */
  autoFlag: (line: BrokerSummaryLine) => boolean;
  emptyLabel: string;
  onChange: (selected: number[], flagged: number[]) => void;
}

/** Liste de sous-catégories à cocher, chacune pouvant porter un indicateur (salaire, s'arrête…). */
export function LineSelector({
  lines,
  months,
  selected,
  flagged,
  flagLabel,
  flagAria,
  autoFlag,
  emptyLabel,
  onChange,
}: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');

  if (lines.length === 0) return <p className="text-sm text-content-subtle">{emptyLabel}</p>;

  const toggleSelected = (line: BrokerSummaryLine) => {
    const key = lineKey(line);
    if (selected.includes(key)) {
      onChange(
        selected.filter((k) => k !== key),
        flagged.filter((k) => k !== key),
      );
    } else {
      onChange([...selected, key], autoFlag(line) ? [...flagged, key] : flagged);
    }
  };

  const toggleFlag = (key: number) => {
    onChange(
      selected,
      flagged.includes(key) ? flagged.filter((k) => k !== key) : [...flagged, key],
    );
  };

  return (
    <ul className="divide-y divide-line-subtle">
      {lines.map((line) => {
        const key = lineKey(line);
        const name = lineName(line, t('settings.uncategorized'));
        const isSelected = selected.includes(key);
        return (
          <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <label className="flex items-center gap-2 min-w-0 flex-1 basis-40 text-sm text-content">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-brand-600"
                checked={isSelected}
                onChange={() => toggleSelected(line)}
                aria-label={t('settings.retain', { name })}
              />
              <span className="min-w-0 wrap-break-word">
                {name}
                {line.category !== '' && (
                  <span className="text-content-subtle"> · {line.category}</span>
                )}
              </span>
            </label>
            <span className="text-xs text-content-muted tabular-nums">
              {t('settings.average', { amount: fmtCurrency(monthlyAverage(line.total, months)) })}
            </span>
            {isSelected && flagLabel !== undefined && (
              <label className="flex items-center gap-1.5 text-xs text-content-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-600"
                  checked={flagged.includes(key)}
                  onChange={() => toggleFlag(key)}
                  aria-label={flagAria(name)}
                />
                {flagLabel}
              </label>
            )}
          </li>
        );
      })}
    </ul>
  );
}
