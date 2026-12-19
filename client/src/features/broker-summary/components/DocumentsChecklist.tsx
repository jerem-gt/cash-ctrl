import { Printer } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';

import type { BrokerComputation } from '../lib/calc';
import { type DocumentKey, requiredDocuments } from '../lib/documents';
import { PAPER, PaperHeader } from './Paper';

function Group({
  title,
  items,
  highlight = false,
}: Readonly<{ title: string; items: DocumentKey[]; highlight?: boolean }>) {
  const { t } = useTranslation('brokerSummary');
  return (
    <div
      className={`rounded-xl px-5 py-4 print:break-inside-avoid ${highlight ? 'bg-brand-50' : 'border border-line'}`}
    >
      <h3 className="pb-2 text-base font-semibold tracking-tight text-brand-800">{title}</h3>
      <ul>
        {items.map((key) => (
          <li
            key={key}
            className="flex gap-3 border-t border-line-subtle py-2.5 leading-snug print:break-inside-avoid"
          >
            <span
              aria-hidden="true"
              className="size-4 shrink-0 rounded-sm border-[1.5px] border-brand-700 bg-white"
            />
            {t(`documents.${key}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Pense-bête personnel : jamais imprimé avec le document remis au courtier. */
export function DocumentsChecklist({
  computation,
  onPrint,
}: Readonly<{ computation: BrokerComputation; onPrint: () => void }>) {
  const { t } = useTranslation('brokerSummary');
  const titleId = useId();
  const { firstMeeting, fullFile } = requiredDocuments(computation);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-content-muted">{t('documents.private_note')}</p>
        <Button onClick={onPrint}>
          <Printer size={14} className="mr-1.5" />
          {t('documents.print')}
        </Button>
      </div>
      <section aria-labelledby={titleId} className={PAPER}>
        <PaperHeader title={t('documents.title')} titleId={titleId} aside={t('documents.note')} />
        <div className="grid items-start gap-4 @xl:grid-cols-2 print:grid-cols-2">
          <Group title={t('documents.first_meeting')} items={firstMeeting} highlight />
          <Group title={t('documents.full_file')} items={fullFile} />
        </div>
      </section>
    </div>
  );
}
