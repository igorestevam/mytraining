import { Link, useLocation } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { DownloadCloud, RefreshCw, X } from 'lucide-react';
import { db } from '@/db';
import { usePwa } from '@/contexts/PwaContext';
import { useSettings } from '@/hooks/useData';
import { Button, IconButton } from './ui';

const DAY = 86_400_000;

/** Avisos discretos: atualização disponível e lembrete periódico de backup. */
export function AppBanners({ hasActiveSession }: { hasActiveSession: boolean }) {
  const { needRefresh, applyUpdate, dismissUpdate } = usePwa();
  const settings = useSettings();
  // O lembrete aparece na tela inicial (ao abrir o app), não em todas as abas.
  const onToday = useLocation().pathname === '/';
  const reminder = useLiveQuery(async () => {
    if (!settings || settings.backupReminderDays <= 0) return false;
    const snooze = await db.meta.get('backupReminderSnoozedAt');
    if (typeof snooze?.value === 'number' && Date.now() - snooze.value < DAY) return false;
    const hasData = (await db.sessions.where('status').equals('completed').count()) > 0 || (await db.media.count()) > 0;
    if (!hasData) return false;
    if (!settings.lastBackupAt) return true;
    return Date.now() - settings.lastBackupAt > settings.backupReminderDays * DAY;
  }, [settings?.lastBackupAt, settings?.backupReminderDays]);

  return (
    <div className="pt-safe">
      {needRefresh && (
        <div className="animate-fade-in mt-3 flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 p-3" role="status">
          <RefreshCw className="size-5 shrink-0 text-accent-text" aria-hidden />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">Nova versão disponível</div>
            <div className="text-muted">
              {hasActiveSession
                ? 'Finalize ou cancele o treino atual para atualizar. Seus dados serão preservados.'
                : 'Seus dados, fichas, vídeos e histórico serão preservados.'}
            </div>
          </div>
          {!hasActiveSession && (
            <Button size="sm" variant="primary" onClick={() => void applyUpdate()}>
              Atualizar
            </Button>
          )}
          <IconButton label="Dispensar aviso de atualização" icon={X} onClick={dismissUpdate} />
        </div>
      )}
      {reminder && onToday && !hasActiveSession && (
        <div className="animate-fade-in mt-3 flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3" role="status">
          <DownloadCloud className="size-5 shrink-0 text-warning" aria-hidden />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">Hora de fazer um backup</div>
            <div className="text-muted">O iOS pode apagar dados locais em algumas situações.</div>
          </div>
          <Link to="/ajustes/backup" className="inline-flex min-h-11 items-center rounded-xl bg-card px-3 text-sm font-semibold">
            Backup
          </Link>
          <IconButton
            label="Lembrar amanhã"
            icon={X}
            onClick={() => void db.meta.put({ key: 'backupReminderSnoozedAt', value: Date.now() })}
          />
        </div>
      )}
    </div>
  );
}
