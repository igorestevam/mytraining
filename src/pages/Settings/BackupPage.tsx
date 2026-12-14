import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, FileArchive, FileJson, Loader2, Upload } from 'lucide-react';
import { db } from '@/db';
import { useOpenSession, useSettings } from '@/hooks/useData';
import { Button, Card, PageHeader, SectionTitle, Sheet } from '@/components/common/ui';
import {
  BackupValidationError,
  estimateFullBackupSize,
  exportJsonBackup,
  exportZipBackup,
  IncompatibleBackupError,
  markBackupDone,
  parseBackupFile,
  restoreBackup,
  type ParsedBackup,
} from '@/services/backupService';
import { StorageFullError } from '@/services/storageService';
import { saveFile } from '@/utils/download';
import { formatBytes } from '@/utils/format';
import { formatDateTime } from '@/utils/date';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';

const LARGE_EXPORT = 300 * 1024 * 1024;

export default function BackupPage() {
  const settings = useSettings();
  const open = useOpenSession();
  const size = useLiveQuery(() => estimateFullBackupSize(), []);
  const lastRestore = useLiveQuery(() => db.meta.get('lastRestoreAt'), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { confirm } = useDialog();
  const toast = useToast();
  const navigate = useNavigate();

  async function doExport(kind: 'json' | 'zip') {
    if (kind === 'zip' && size && size.videoBytes > LARGE_EXPORT) {
      const ok = await confirm({
        title: 'Backup grande',
        message: `Os vídeos somam ${formatBytes(size.videoBytes)}. A exportação pode demorar e exigir espaço livre no aparelho. Deseja continuar?`,
        confirmLabel: 'Exportar',
      });
      if (!ok) return;
    }
    setBusy(kind);
    try {
      const { blob, filename } = kind === 'json' ? await exportJsonBackup() : await exportZipBackup();
      const saved = await saveFile(blob, filename);
      if (saved) {
        await markBackupDone();
        toast(`Backup gerado (${formatBytes(blob.size)}).`);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível exportar.', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    setBusy('parse');
    try {
      setParsed(await parseBackupFile(file));
    } catch (e) {
      setImportError(
        e instanceof BackupValidationError || e instanceof IncompatibleBackupError ? e.message : 'Não foi possível ler o arquivo de backup.',
      );
    } finally {
      setBusy(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function doRestore() {
    if (!parsed) return;
    const ok = await confirm({
      title: 'Substituir os dados atuais?',
      message:
        'Os dados deste aparelho (histórico, fichas, exercícios e ajustes) serão substituídos pelos do backup. Se algo falhar, nada será alterado. Recomendamos exportar um backup atual antes.',
      confirmLabel: 'Restaurar backup',
      danger: true,
      requireText: 'RESTAURAR',
    });
    if (!ok) return;
    setBusy('restore');
    try {
      await restoreBackup(parsed);
      setParsed(null);
      toast('Backup restaurado com sucesso!');
      navigate('/', { replace: true });
    } catch (e) {
      toast(e instanceof StorageFullError ? e.message : `Falha na restauração. Seus dados atuais foram preservados. ${e instanceof Error ? e.message : ''}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  const s = parsed?.summary;
  return (
    <div className="animate-fade-in">
      <PageHeader title="Backup" back="/ajustes" />
      <Card className="border-warning/30">
        <div className="flex gap-3">
          <AlertTriangle className="size-5 shrink-0 text-warning" aria-hidden />
          <p className="text-sm text-muted">
            Seus dados existem apenas neste aparelho. O iOS pode removê-los em algumas circunstâncias (por exemplo, pouco espaço ou
            longos períodos sem uso). Faça backups periódicos e guarde-os no app Arquivos ou no iCloud Drive.
          </p>
        </div>
        <p className="mt-3 text-sm">
          Último backup: <strong>{settings?.lastBackupAt ? formatDateTime(settings.lastBackupAt) : 'nunca'}</strong>
        </p>
      </Card>

      <SectionTitle>Exportar</SectionTitle>
      <div className="flex flex-col gap-2">
        <Card>
          <div className="flex items-start gap-3">
            <FileJson className="size-6 shrink-0 text-accent-text" aria-hidden />
            <div className="flex-1">
              <h3 className="font-semibold">Backup simples (JSON)</h3>
              <p className="text-sm text-muted">
                Exercícios, fichas, cronogramas, fases, histórico, ajustes, sessão ativa e metadados dos vídeos.{' '}
                <strong className="text-fg">Não inclui os arquivos de vídeo.</strong>
              </p>
            </div>
          </div>
          <Button className="mt-3" full variant="primary" disabled={!!busy} onClick={() => void doExport('json')} icon={busy === 'json' ? Loader2 : undefined}>
            Exportar JSON
          </Button>
        </Card>
        <Card>
          <div className="flex items-start gap-3">
            <FileArchive className="size-6 shrink-0 text-accent-text" aria-hidden />
            <div className="flex-1">
              <h3 className="font-semibold">Backup completo (ZIP)</h3>
              <p className="text-sm text-muted">
                Tudo do backup simples + {size?.videoCount ?? 0} vídeo(s) ({formatBytes(size?.videoBytes)}), manifesto de arquivos, versão do formato e data.
                Os vídeos não são recomprimidos.
              </p>
            </div>
          </div>
          <Button className="mt-3" full disabled={!!busy} onClick={() => void doExport('zip')} icon={busy === 'zip' ? Loader2 : undefined}>
            Exportar ZIP completo
          </Button>
        </Card>
      </div>

      <SectionTitle>Importar</SectionTitle>
      <Card>
        <p className="text-sm text-muted">
          Selecione um backup .json ou .zip do MyTraining (pelo app Arquivos). O conteúdo é validado e um resumo é exibido antes de qualquer
          alteração.
        </p>
        {open && <p className="mt-2 text-sm text-warning">Finalize ou cancele o treino em andamento antes de restaurar um backup.</p>}
        <input ref={inputRef} type="file" accept=".json,.zip,application/json,application/zip" className="sr-only" data-testid="backup-input" aria-label="Selecionar arquivo de backup" onChange={(e) => void onFile(e.target.files?.[0])} />
        <Button className="mt-3" full icon={busy === 'parse' ? Loader2 : Upload} disabled={!!busy || !!open} onClick={() => inputRef.current?.click()}>
          Selecionar arquivo de backup
        </Button>
        {importError && (
          <p className="mt-3 rounded-2xl bg-danger/10 p-3 text-sm text-danger" role="alert">
            {importError}
          </p>
        )}
      </Card>

      <Sheet
        open={!!parsed}
        onClose={() => setParsed(null)}
        title="Resumo do backup"
        footer={
          <div className="flex flex-col gap-2">
            <Button variant="primary" size="lg" full disabled={busy === 'restore'} onClick={() => void doRestore()}>
              {busy === 'restore' ? 'Restaurando…' : 'Restaurar este backup'}
            </Button>
            <Button size="lg" full variant="ghost" onClick={() => setParsed(null)}>
              Cancelar
            </Button>
          </div>
        }
      >
        {s && (
          <>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted">Exportado em</dt>
              <dd className="text-right">{s.exportedAt ? formatDateTime(Date.parse(s.exportedAt)) : '—'}</dd>
              <dt className="text-muted">Tipo</dt>
              <dd className="text-right">{s.kind === 'zip' ? 'Completo (ZIP)' : 'Simples (JSON)'}</dd>
              <dt className="text-muted">Versão do app</dt>
              <dd className="text-right">{s.appVersion}</dd>
              <dt className="text-muted">Exercícios</dt>
              <dd className="text-right">{s.exercises}</dd>
              <dt className="text-muted">Fichas</dt>
              <dd className="text-right">{s.templates}</dd>
              <dt className="text-muted">Fases</dt>
              <dd className="text-right">{s.phases}</dd>
              <dt className="text-muted">Treinos no histórico</dt>
              <dd className="text-right">{s.sessionsCompleted}</dd>
              <dt className="text-muted">Treino em andamento</dt>
              <dd className="text-right">{s.hasOpenSession ? 'Sim' : 'Não'}</dd>
              <dt className="text-muted">Vídeos incluídos</dt>
              <dd className="text-right">
                {s.videosIncluded} ({formatBytes(s.videoBytes)})
              </dd>
            </dl>
            {parsed!.warnings.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 rounded-2xl bg-warning/10 p-3 pl-7 text-sm text-warning">
                {parsed!.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-sm text-muted">Os dados atuais serão substituídos. A operação é atômica: se falhar, nada é alterado.</p>
          </>
        )}
      </Sheet>
      {typeof lastRestore?.value === 'number' && (
        <p className="mt-4 text-xs text-muted">Última restauração: {formatDateTime(lastRestore.value)}</p>
      )}
    </div>
  );
}
