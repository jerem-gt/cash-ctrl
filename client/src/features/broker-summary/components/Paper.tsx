import type { ReactNode } from 'react';

// Firefox ignore les requêtes de conteneur à l'impression : chaque variante @xl est doublée en print.
/** Feuille commune aux documents imprimables : claire dans les deux thèmes, sans cadre à l'impression. */
export const PAPER =
  'paper @container font-display bg-surface text-content text-sm rounded-2xl border border-line shadow-sm p-4 sm:p-6 md:p-8 space-y-6 print:space-y-3 print:border-0 print:shadow-none print:rounded-none print:px-1 print:py-0 print:text-xs';

export function PaperHeader({
  eyebrow,
  title,
  titleId,
  details,
  note,
  aside,
}: Readonly<{
  eyebrow?: string;
  title: string;
  titleId?: string;
  details?: string;
  /** Seconde ligne, plus discrète. */
  note?: string;
  aside?: ReactNode;
}>) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-xl bg-sidebar-bg px-5 py-5 text-white @xl:px-7 @xl:py-6 print:px-7 print:py-3">
      <div className="min-w-0 flex-1 basis-60">
        {eyebrow !== undefined && <p className="mb-1 font-medium text-brand-200">{eyebrow}</p>}
        <h2
          id={titleId}
          className="text-2xl font-semibold tracking-tight wrap-break-word @xl:text-3xl print:text-3xl"
        >
          {title}
        </h2>
        {details !== undefined && <p className="mt-1 text-brand-100">{details}</p>}
        {note !== undefined && <p className="mt-0.5 text-xs text-brand-200">{note}</p>}
      </div>
      {aside !== undefined && <div className="min-w-0 text-brand-100">{aside}</div>}
    </header>
  );
}

export function DocSection({
  title,
  aside,
  splittable = false,
  children,
}: Readonly<{ title: string; aside?: string; splittable?: boolean; children: ReactNode }>) {
  return (
    <section
      className={`space-y-2.5 print:space-y-1.5 ${splittable ? '' : 'print:break-inside-avoid'}`}
    >
      <div className="print:break-after-avoid flex flex-wrap items-baseline justify-between gap-x-4 border-b-2 border-brand-600 pb-1.5">
        <h3 className="text-base font-semibold tracking-tight text-brand-800">{title}</h3>
        {aside !== undefined && <p className="min-w-0 text-content-muted">{aside}</p>}
      </div>
      {children}
    </section>
  );
}
