import { ArrowLeft, Calculator, FolderOpen, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Alert, Button, Card, ConfirmModal, Skeleton } from '@/components/ui';
import { BrokerDocument } from '@/features/broker-summary/components/BrokerDocument';
import { BrokerSettingsPanel } from '@/features/broker-summary/components/BrokerSettingsPanel';
import { DocumentsChecklist } from '@/features/broker-summary/components/DocumentsChecklist';
import { SavesModal } from '@/features/broker-summary/components/SavesModal';
import { useBrokerSettings } from '@/features/broker-summary/hooks/useBrokerSettings';
import { useBrokerSummary } from '@/features/broker-summary/hooks/useBrokerSummary';
import { computeBrokerSummary, withDefaultExpenses } from '@/features/broker-summary/lib/calc';
import { computeProject, projectLabel } from '@/features/broker-summary/lib/project';
import { forgetLastSave } from '@/features/broker-summary/lib/saves';
import { useAccounts } from '@/hooks/useAccounts';
import { useMe } from '@/hooks/useAuth';

function BrokerSummaryContent({
  userId,
  username,
}: Readonly<{ userId: number; username: string }>) {
  const { t } = useTranslation('brokerSummary');
  const { settings: stored, isPersisted, update, reset } = useBrokerSettings(userId);
  const [confirmClear, setConfirmClear] = useState(false);
  const [savesOpen, setSavesOpen] = useState(false);
  const summaryQuery = useBrokerSummary();
  const accountsQuery = useAccounts();
  const summary = summaryQuery.data;
  const settings = useMemo(
    () => (summary ? withDefaultExpenses(stored, summary) : stored),
    [stored, summary],
  );
  const accounts = accountsQuery.data;
  const isLoading = summaryQuery.isLoading || accountsQuery.isLoading;
  const isError = summaryQuery.isError || accountsQuery.isError;

  const computation = useMemo(
    () => (summary && accounts ? computeBrokerSummary(summary, settings, accounts) : null),
    [summary, settings, accounts],
  );
  const project = computation === null ? null : computeProject(settings, computation);
  const missingAvailability = computation?.withoutAvailability ?? [];
  const isReady = computation !== null && missingAvailability.length === 0;
  const name = settings.name.trim() === '' ? username : settings.name.trim();

  // Le navigateur reprend le titre de l'onglet en en-tête imprimé et comme nom du PDF.
  const [printTarget, setPrintTarget] = useState<'document' | 'checklist'>('document');
  const isChecklistPrint = printTarget === 'checklist';
  const documentTitle = isChecklistPrint ? t('documents.title') : `${t('doc.title')} - ${name}`;
  useEffect(() => {
    const previous = document.title;
    document.title = documentTitle;
    return () => {
      document.title = previous;
    };
  }, [documentTitle]);

  // Sans action explicite (Ctrl+P compris), seul le document du courtier s'imprime.
  useEffect(() => {
    const restore = () => setPrintTarget('document');
    globalThis.addEventListener('afterprint', restore);
    return () => globalThis.removeEventListener('afterprint', restore);
  }, []);

  const print = (target: 'document' | 'checklist') => {
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- print() fige le DOM : il doit déjà être à jour
    flushSync(() => setPrintTarget(target));
    globalThis.print();
  };

  const handleClear = () => {
    reset();
    forgetLastSave(userId);
    setConfirmClear(false);
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 print:hidden">
        <Link
          to="/reports"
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
            <Link
              to="/reports/loan-simulator"
              className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-content transition-all duration-100 hover:bg-surface-muted"
            >
              <Calculator size={14} className="mr-1.5" />
              {t('page.simulate')}
            </Link>
            <Button onClick={() => setSavesOpen(true)}>
              <FolderOpen size={14} className="mr-1.5" />
              {t('saves.title')}
            </Button>
            <Button variant="primary" onClick={() => print('document')} disabled={!isReady}>
              <Printer size={14} className="mr-1.5" />
              {t('page.print')}
            </Button>
          </div>
        </div>
        <p className="text-xs text-content-muted">{t('page.local_only')}</p>
      </div>

      {!isPersisted && (
        <div className="print:hidden">
          <Alert variant="warning">{t('page.not_persisted')}</Alert>
        </div>
      )}

      {isError && (
        <div className="print:hidden">
          <Alert variant="error">{t('page.load_error')}</Alert>
        </div>
      )}

      {isLoading && !isError && (
        <div className="space-y-5 animate-pulse print:hidden">
          <Card>
            <Skeleton className="h-3 w-40 mb-4" />
            <Skeleton className="h-44" />
          </Card>
        </div>
      )}

      {summary && accounts && computation && project && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] xl:items-start print:block">
          <BrokerSettingsPanel
            settings={settings}
            update={update}
            summary={summary}
            accounts={accounts}
            computation={computation}
            project={project}
            onClear={() => setConfirmClear(true)}
          />
          {missingAvailability.length > 0 && (
            <div>
              <Alert variant="warning">
                <p>{t('page.availability_missing')}</p>
                <ul className="my-2 list-disc pl-5">
                  {missingAvailability.map((a) => (
                    <li key={a.id}>
                      {a.name} · {a.type}
                    </li>
                  ))}
                </ul>
                <Link to="/settings" className="underline print:hidden">
                  {t('page.availability_link')}
                </Link>
              </Alert>
            </div>
          )}
          {isReady && (
            <div className="space-y-5 print:space-y-0">
              <div className={isChecklistPrint ? 'print:hidden' : undefined}>
                <BrokerDocument
                  name={name}
                  settings={settings}
                  computation={computation}
                  project={project}
                />
              </div>
              <div className={isChecklistPrint ? undefined : 'print:hidden'}>
                <DocumentsChecklist computation={computation} onPrint={() => print('checklist')} />
              </div>
            </div>
          )}
        </div>
      )}

      {savesOpen && (
        <SavesModal
          userId={userId}
          settings={stored}
          projectName={projectLabel(t, stored.projectType, project?.price ?? null)}
          onLoad={update}
          onClose={() => setSavesOpen(false)}
        />
      )}

      {confirmClear && (
        <ConfirmModal
          title={t('page.clear_title')}
          body={t('page.clear_body')}
          onConfirm={handleClear}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
}

export default function BrokerSummaryPage() {
  const { data: me } = useMe();
  if (!me) return null;
  // La clé isole l'état des réglages d'un compte à l'autre.
  return <BrokerSummaryContent key={me.id} userId={me.id} username={me.username} />;
}
