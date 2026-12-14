import { useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import { ActiveSessionExistsError, getOpenSession, startSession } from '@/services/workoutService';
import { unlockAudio } from '@/utils/feedback';

/** Fluxo de "Iniciar treino" (item 12) com proteção contra sessões simultâneas e cliques repetidos. */
export function useStartWorkout() {
  const navigate = useNavigate();
  const { confirm } = useDialog();
  const toast = useToast();
  const busy = useRef(false);

  return useCallback(
    async (templateId: string, opts: { manual?: boolean; confirmTitle?: string; confirmMessage?: string } = {}) => {
      if (busy.current) return;
      busy.current = true;
      try {
        unlockAudio();
        const open = await getOpenSession();
        if (open) {
          toast('Já existe um treino em andamento.', 'warning');
          navigate('/treino');
          return;
        }
        if (opts.manual) {
          const ok = await confirm({
            title: opts.confirmTitle ?? 'Iniciar treino manualmente?',
            message: opts.confirmMessage ?? 'Este treino não está programado para hoje.',
            confirmLabel: 'Iniciar treino',
            cancelLabel: 'Voltar',
          });
          if (!ok) return;
        }
        await startSession(templateId, { manual: opts.manual });
        navigate('/treino');
      } catch (err) {
        if (err instanceof ActiveSessionExistsError) {
          navigate('/treino');
        } else {
          toast(err instanceof Error ? err.message : 'Não foi possível iniciar o treino.', 'error');
        }
      } finally {
        busy.current = false;
      }
    },
    [confirm, navigate, toast],
  );
}
