import { useLiveQuery } from 'dexie-react-hooks';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { chooseProgramUpdate, loadPendingProgramUpdate } from '@/services/programUpdateService';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import { Button, Card } from '@/components/common/ui';

/**
 * Atualização das fichas para a V1.1 quando o usuário personalizou as fichas padrão
 * (nada é substituído sem autorização) ou quando havia um treino em andamento.
 */
export function ProgramUpdateCard() {
  const pending = useLiveQuery(() => loadPendingProgramUpdate(), []);
  const { confirm } = useDialog();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!pending) return null;

  if (pending.reason === 'active_session') {
    return (
      <Card className="mt-4 border-accent/40">
        <div className="flex gap-3">
          <RefreshCw className="size-6 shrink-0 text-accent-text" aria-hidden />
          <p className="text-sm text-muted">
            As fichas atualizadas para os equipamentos da academia serão aplicadas quando o treino em andamento for finalizado ou
            cancelado.
          </p>
        </div>
      </Card>
    );
  }

  async function apply() {
    const ok = await confirm({
      title: 'Aplicar o novo programa?',
      message:
        'As fichas padrão passam a usar os equipamentos disponíveis na academia. Uma cópia das suas fichas atuais será guardada com o sufixo "(anterior)". Histórico, vídeos e configurações não são alterados.',
      confirmLabel: 'Aplicar e guardar cópia',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await chooseProgramUpdate('apply');
      if (r.status === 'deferred') toast('Finalize ou cancele o treino em andamento antes.', 'warning');
      else toast(r.status === 'applied' && r.copies ? `Programa atualizado. ${r.copies} ficha(s) anterior(es) guardada(s).` : 'Programa atualizado.');
    } finally {
      setBusy(false);
    }
  }

  async function keep() {
    const ok = await confirm({
      title: 'Manter minhas fichas?',
      message:
        'Suas fichas continuam como estão. Você pode aplicar o programa atualizado depois em Ajustes → Restaurar fichas padrão (com cópia das suas).',
      confirmLabel: 'Manter minhas fichas',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await chooseProgramUpdate('keep');
      toast('Suas fichas foram mantidas.', 'info');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-4 border-accent/40" as="section">
      <div className="flex gap-3">
        <RefreshCw className="size-6 shrink-0 text-accent-text" aria-hidden />
        <div className="min-w-0">
          <h2 className="font-semibold">Fichas atualizadas disponíveis</h2>
          <p className="mt-1 text-sm text-muted">
            Há um programa atualizado para os equipamentos da sua academia. Como você personalizou as fichas, nada foi alterado sem
            sua autorização.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            <Button size="sm" variant="primary" disabled={busy} onClick={() => void apply()}>
              Aplicar novo programa (guardar cópia das minhas fichas)
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void keep()}>
              Manter minhas fichas
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
