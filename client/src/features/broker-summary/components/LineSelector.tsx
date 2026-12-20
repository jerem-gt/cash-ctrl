import type { BrokerSummaryLine } from '@cashctrl/types';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { fmtCurrency } from '@/lib/format';

import { lineKey, lineName, monthlyAverage } from '../lib/calc';

export interface LineFlag {
  label: string;
  aria: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface Props {
  lines: BrokerSummaryLine[];
  months: number;
  selected: number[];
  /** Indicateurs proposés pour une ligne retenue (remplacé, s'arrête…). */
  flagsOf: (line: BrokerSummaryLine, name: string) => LineFlag[];
  emptyLabel: string;
  onToggle: (line: BrokerSummaryLine, checked: boolean) => void;
}

/** Lignes montrées d'emblée, en plus de celles retenues. */
const FIRST_LINES = 5;

/** Liste de sous-catégories à cocher, chacune pouvant porter des indicateurs. */
export function LineSelector({
  lines,
  months,
  selected,
  flagsOf,
  emptyLabel,
  onToggle,
}: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const [showAll, setShowAll] = useState(false);

  if (lines.length === 0) return <p className="text-sm text-content-subtle">{emptyLabel}</p>;

  const shortList = lines.filter((l, i) => i < FIRST_LINES || selected.includes(lineKey(l)));
  const hiddenCount = lines.length - shortList.length;
  const visible = showAll ? lines : shortList;

  return (
    <div>
      <ul className="divide-y divide-line-subtle">
        {visible.map((line) => {
          const key = lineKey(line);
          const name = lineName(line, t('settings.uncategorized'));
          const isSelected = selected.includes(key);
          const flags = isSelected ? flagsOf(line, name) : [];
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <label className="flex items-center gap-2 min-w-0 flex-1 basis-40 text-sm text-content">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-brand-600"
                  checked={isSelected}
                  onChange={(e) => onToggle(line, e.target.checked)}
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
              {flags.map((flag) => (
                <label
                  key={flag.label}
                  className="flex items-center gap-1.5 text-xs text-content-secondary"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-brand-600"
                    checked={flag.checked}
                    onChange={(e) => flag.onChange(e.target.checked)}
                    aria-label={flag.aria}
                  />
                  {flag.label}
                </label>
              ))}
            </li>
          );
        })}
      </ul>
      {hiddenCount > 0 && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="mt-1 text-xs font-medium text-brand-600 hover:underline"
        >
          {showAll ? t('settings.show_less') : t('settings.show_more', { count: hiddenCount })}
        </button>
      )}
    </div>
  );
}
