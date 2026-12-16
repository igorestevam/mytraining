import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  CalendarRange,
  ChevronRight,
  DownloadCloud,
  Film,
  GraduationCap,
  HardDrive,
  Layers,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Trash2,
  Wifi,
} from 'lucide-react';
import { db } from '@/db';
import { CURRENT_DB_VERSION } from '@/db/migrations';
import { usePhases, useSettings, useOpenSession } from '@/hooks/useData';
import { Badge, Card, Field, ListButton, PageHeader, SectionTitle, Segmented, Stepper, Toggle, inputClass } from '@/components/common/ui';
import { updateSettings, deleteAllData } from '@/services/settingsService';
import { restoreDefaultProgram } from '@/services/programService';
import { getStorageInfo, requestPersistentStorage, type StorageInfo } from '@/services/storageService';
import { getMediaUsageBytes } from '@/services/mediaService';
import { usePwa, isPrecached } from '@/contexts/PwaContext';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import { APP_VERSION, BUILD_ID } from '@/constants';
import { formatBytes } from '@/utils/format';
import { formatDateTime } from '@/utils/date';
import { canVibrate } from '@/utils/feedback';
import { isStandalone } from '@/utils/platform';
import type { ThemePreference } from '@/types';

export default function SettingsPage() {
  const settings = useSettings();
  const phases = usePhases();
  const open = useOpenSession();
  const navigate = useNavigate();
  const { confirm, choose } = useDialog();
  const toast = useToast();
  const { offlineReady, swSupported, needRefresh, applyUpdate, checkForUpdate } = usePwa();
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [precached, setPrecached] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const mediaBytes = useLiveQuery(() => getMediaUsageBytes(), []);
  const videoCount = useLiveQuery(() => db.media.count(), []);

  useEffect(() => {
    void getStorageInfo().then(setStorage);
    void isPrecached().then(setPrecached);
  }, []);
  useEffect(() => {
    if (settings) setName(settings.displayName);
  }, [settings?.displayName]);

  if (!settings) return <div aria-busy="true" className="py-20" />;
  const activePhase = phases?.find((p) => p.id === settings.activePhaseId);
  const ready = offlineReady || precached === true;

  async function onRestoreDefaults() {
    if (open) return toast('Finalize ou cancele o treino em andamento antes.', 'warning');
    const choice = await choose({
      title: 'Restaurar fichas padrão',
      message:
        'As 3 fases padrão, suas fichas e dias de treino voltam ao programa atual (V1.1). Fichas padrão que você personalizou são guardadas como cópia "(anterior)". Seu histórico, seus vídeos, suas fichas e as fases que você criou são preservados.',
      options: [
        { value: 'program', label: 'Restaurar fases e fichas', primary: true },
        { value: 'all', label: 'Restaurar também os exercícios padrão', description: 'Textos dos exercícios padrão voltam ao original; vídeos são mantidos.' },
      ],
    });
    if (!choice) return;
    const { copies } = await restoreDefaultProgram({ includeExercises: choice === 'all', keepCopies: true });
    toast(copies ? `Fichas padrão restauradas. ${copies} ficha(s) anterior(es) guardada(s) como cópia.` : 'Fichas padrão restauradas.');
  }

  async function onDeleteAll() {
    if (open) return toast('Finalize ou cancele o treino em andamento antes.', 'warning');
    const ok = await confirm({
      title: 'Apagar todos os dados?',
      message:
        'Isso remove permanentemente deste aparelho: histórico, fichas personalizadas, exercícios, vídeos e ajustes. Recomendamos exportar um backup completo antes. Esta ação não pode ser desfeita.',
      confirmLabel: 'Apagar tudo',
      danger: true,
      requireText: 'APAGAR',
    });
    if (!ok) return;
    await deleteAllData();
    toast('Todos os dados foram apagados.', 'info');
    navigate('/bem-vindo', { replace: true });
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title="Ajustes" />

      <SectionTitle>Perfil</SectionTitle>
      <Card>
        <Field label="Nome de exibição (opcional)">
          <input
            className={inputClass}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name !== settings.displayName && void updateSettings({ displayName: name.trim() }).then(() => toast('Nome salvo.'))}
          />
        </Field>
      </Card>

      <SectionTitle>Aparência</SectionTitle>
      <Card>
        <Segmented<ThemePreference>
          label="Tema"
          value={settings.theme}
          onChange={(theme) => void updateSettings({ theme })}
          options={[
            { value: 'dark', label: 'Escuro' },
            { value: 'light', label: 'Claro' },
            { value: 'system', label: 'Sistema' },
          ]}
        />
      </Card>

      <SectionTitle>Treino</SectionTitle>
      <Card className="py-2">
        <ListButton icon={Layers} title="Fase atual" subtitle={activePhase?.name ?? 'Nenhuma'} onClick={() => navigate('/fases')} right={<ChevronRight className="size-5 text-muted" />} />
        <ListButton
          icon={CalendarRange}
          title="Dias de treinamento"
          subtitle="Programação semanal da fase ativa"
          onClick={() => navigate(activePhase ? `/fases/${activePhase.id}` : '/fases')}
          right={<ChevronRight className="size-5 text-muted" />}
        />
        <div className="px-3 py-2">
          <Stepper label="Descanso padrão" suffix="s" value={settings.defaultRestSeconds} min={15} max={600} step={15} onChange={(v) => void updateSettings({ defaultRestSeconds: v })} />
        </div>
        <div className="px-3">
          <Toggle label="Descanso automático" description="Inicia o cronômetro ao concluir uma série." checked={settings.automaticRestTimer} onChange={(v) => void updateSettings({ automaticRestTimer: v })} />
          <Toggle label="Sons" description="Aviso sonoro ao fim do descanso (com o app aberto)." checked={settings.soundEnabled} onChange={(v) => void updateSettings({ soundEnabled: v })} />
          <Toggle
            label="Vibração"
            description={canVibrate() ? 'Vibra ao fim do descanso.' : 'Não suportada neste navegador (o Safari do iPhone não permite).'}
            checked={settings.vibrationEnabled}
            onChange={(v) => void updateSettings({ vibrationEnabled: v })}
          />
          <Toggle label="Manter tela ligada no treino" description="Quando suportado pelo navegador." checked={settings.keepScreenOn} onChange={(v) => void updateSettings({ keepScreenOn: v })} />
        </div>
      </Card>

      <SectionTitle>Dados e vídeos</SectionTitle>
      <Card className="py-2">
        <ListButton
          icon={DownloadCloud}
          title="Backup e restauração"
          subtitle={settings.lastBackupAt ? `Último backup: ${formatDateTime(settings.lastBackupAt)}` : 'Nenhum backup feito ainda'}
          onClick={() => navigate('/ajustes/backup')}
          right={<ChevronRight className="size-5 text-muted" />}
        />
        <ListButton icon={Film} title="Gerenciar vídeos" subtitle={`${videoCount ?? 0} vídeo(s) · ${formatBytes(mediaBytes)}`} onClick={() => navigate('/ajustes/videos')} right={<ChevronRight className="size-5 text-muted" />} />
        <div className="flex flex-col gap-3 px-3 py-2">
          <Stepper label="Lembrete de backup a cada (dias, 0 = desativado)" value={settings.backupReminderDays} min={0} max={90} onChange={(v) => void updateSettings({ backupReminderDays: v })} />
          <Stepper label="Tamanho máximo por vídeo" suffix="MB" value={settings.maxVideoSizeMB} min={5} max={500} step={5} onChange={(v) => void updateSettings({ maxVideoSizeMB: v })} />
        </div>
      </Card>

      <SectionTitle>Armazenamento e modo offline</SectionTitle>
      <Card>
        <div className="flex items-start gap-3">
          <Wifi className={`mt-0.5 size-5 ${ready ? 'text-success' : 'text-warning'}`} aria-hidden />
          <div className="flex-1">
            <div className="font-medium">{ready ? 'Pronto para uso offline' : swSupported ? 'Preparação offline pendente' : 'Modo offline indisponível'}</div>
            <div className="text-sm text-muted">
              {ready
                ? 'Os arquivos do app estão salvos neste aparelho.'
                : swSupported
                  ? 'Abra o app com internet por alguns segundos para concluir a preparação.'
                  : 'Este navegador não suporta Service Workers.'}
            </div>
            {isStandalone() ? <Badge className="mt-2" tone="success">App instalado</Badge> : <Badge className="mt-2" tone="warning">Aberto no navegador</Badge>}
          </div>
        </div>
        <div className="mt-4 flex items-start gap-3">
          <HardDrive className={`mt-0.5 size-5 ${storage?.persisted ? 'text-success' : 'text-warning'}`} aria-hidden />
          <div className="flex-1 text-sm">
            <div className="font-medium">
              {storage?.persisted === true ? 'Armazenamento persistente concedido' : storage?.persisted === false ? 'Armazenamento não persistente' : 'Persistência desconhecida'}
            </div>
            <div className="text-muted">
              {storage?.usage !== null && storage?.usage !== undefined
                ? `Usando ${formatBytes(storage.usage)}${storage.quota ? ` de ${formatBytes(storage.quota)} disponíveis` : ''}.`
                : 'Estimativa de uso indisponível.'}{' '}
              Mesmo assim, o iOS pode remover dados locais em algumas circunstâncias — mantenha backups.
            </div>
            {storage?.persisted !== true && (
              <button
                type="button"
                className="mt-2 min-h-10 rounded-xl bg-surface px-3 font-medium"
                onClick={() =>
                  void requestPersistentStorage().then(async (r) => {
                    toast(r === true ? 'Armazenamento persistente concedido.' : r === null ? 'Este navegador não oferece essa opção.' : 'O navegador não concedeu a persistência.', r ? 'success' : 'warning');
                    setStorage(await getStorageInfo());
                  })
                }
              >
                Solicitar armazenamento persistente
              </button>
            )}
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-surface px-3 text-sm font-medium" onClick={() => void checkForUpdate().then(() => toast(navigator.onLine ? 'Verificação concluída.' : 'Sem conexão: tente quando estiver online.', 'info'))}>
            <RefreshCw className="size-4" aria-hidden /> Procurar atualização
          </button>
          {needRefresh && !open && (
            <button type="button" className="min-h-10 rounded-xl bg-accent px-3 text-sm font-semibold text-on-accent" onClick={() => void applyUpdate()}>
              Atualizar agora
            </button>
          )}
        </div>
      </Card>

      <SectionTitle>Ajuda</SectionTitle>
      <Card className="py-2">
        <ListButton icon={Smartphone} title="Instalar no iPhone" onClick={() => navigate('/instalar')} right={<ChevronRight className="size-5 text-muted" />} />
        <ListButton icon={GraduationCap} title="Guia de treinamento" onClick={() => navigate('/guia')} right={<ChevronRight className="size-5 text-muted" />} />
        <ListButton icon={BookOpen} title="Referências científicas" onClick={() => navigate('/referencias')} right={<ChevronRight className="size-5 text-muted" />} />
      </Card>

      <SectionTitle>Restaurar e apagar</SectionTitle>
      <Card className="py-2">
        <ListButton icon={RotateCcw} title="Restaurar fichas padrão" subtitle="Não apaga histórico nem vídeos" onClick={() => void onRestoreDefaults()} />
        <ListButton icon={Trash2} danger title="Apagar todos os dados" subtitle="Exige confirmação reforçada" onClick={() => void onDeleteAll()} />
      </Card>

      <p className="mt-6 text-center text-xs text-muted">
        MyTraining v{APP_VERSION} ({BUILD_ID}) · banco local v{CURRENT_DB_VERSION}
        <br />
        Uso pessoal · sem rastreamento · dados apenas neste aparelho
      </p>
    </div>
  );
}
