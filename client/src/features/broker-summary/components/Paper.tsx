import type { ReactNode } from 'react';

// Firefox ignore les requêtes de conteneur à l'impression : chaque variante @xl est doublée en print.
/** Feuille commune aux documents imprimables : claire dans les deux thèmes, sans cadre à l'impression. */
export const PAPER =
  'paper @container font-display bg-surface text-content text-sm rounded-2xl border border-line shadow-sm p-4 sm:p-6 md:p-8 space-y-6 print:space-y-4 print:border-0 print:shadow-none print:rounded-none print:px-1 print:py-0 print:text-xs';

export function PaperHeader({
  eyebrow,
  title,
  titleId,
  details,
  aside,
}: Readonly<{
  eyebrow?: string;
  title: string;
  titleId?: string;
  details?: string;
  aside: ReactNode;
}>) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-xl bg-sidebar-bg px-5 py-5 text-white @xl:px-7 @xl:py-6 print:px-7 print:py-4">
      <div className="min-w-0 flex-1 basis-60">
        {eyebrow !== undefined && <p className="mb-1 font-medium text-brand-200">{eyebrow}</p>}
        <h2
          id={titleId}
          className="text-2xl font-semibold tracking-tight wrap-break-word @xl:text-3xl print:text-3xl"
        >
          {title}
        </h2>
        {details !== undefined && details !== '' && (
          <p className="mt-1 wrap-break-word text-brand-100">{details}</p>
        )}
      </div>
      <p className="text-brand-100">{aside}</p>
    </header>
  );
}
