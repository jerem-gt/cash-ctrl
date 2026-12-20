import { ChevronDown, TriangleAlert } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  title: string;
  /** Aperçu du contenu, lisible rubrique fermée. */
  summary: string;
  /** Signale une alerte que la rubrique fermée cacherait. */
  needsCheck?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** Rubrique repliable des réglages ; le contenu reste monté pour garder l'état des champs. */
export function SettingsSection({
  title,
  summary,
  needsCheck = false,
  isOpen,
  onToggle,
  children,
}: Readonly<Props>) {
  const { t } = useTranslation('brokerSummary');
  const panelId = useId();
  return (
    <section className="border-t border-line-subtle first:border-t-0">
      <h3>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-content">{title}</span>{' '}
            <span className="block truncate text-xs text-content-muted">{summary}</span>
          </span>{' '}
          {needsCheck && (
            <>
              <TriangleAlert size={16} aria-hidden="true" className="shrink-0 text-warning" />
              <span className="sr-only">{t('settings.to_check')}</span>
            </>
          )}
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={`shrink-0 text-content-faint transition-transform duration-200 ${isOpen ? '' : '-rotate-90'}`}
          />
        </button>
      </h3>
      <div id={panelId} hidden={!isOpen} className="space-y-5 px-4 pt-1 pb-5">
        {children}
      </div>
    </section>
  );
}

export function FieldGroup({
  title,
  hint,
  children,
}: Readonly<{ title: string; hint?: string; children: ReactNode }>) {
  return (
    <section className="space-y-3">
      <div>
        <h4 className="text-[11px] font-medium uppercase tracking-wider text-content-subtle">
          {title}
        </h4>
        {hint !== undefined && <p className="mt-1 text-xs text-content-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
