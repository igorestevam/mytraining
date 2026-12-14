import { db } from '@/db';
import {
  applyProgramUpdate,
  getPendingProgramUpdate,
  type PendingProgramUpdate,
  type ProgramUpdateMode,
  type ProgramUpdateResult,
} from '@/db/seed/programUpdate';

export type { PendingProgramUpdate, ProgramUpdateResult };

/** Pendência de atualização do programa (V1.1), se houver. */
export function loadPendingProgramUpdate(): Promise<PendingProgramUpdate | null> {
  return getPendingProgramUpdate(db);
}

/**
 * Tenta concluir uma atualização adiada (por exemplo, após finalizar ou cancelar o treino).
 * Nunca substitui personalizações sem escolha explícita do usuário.
 */
export async function resumeDeferredProgramUpdate(): Promise<ProgramUpdateResult | null> {
  const pending = await getPendingProgramUpdate(db);
  if (!pending || pending.reason !== 'active_session') return null;
  return applyProgramUpdate(db, 'auto');
}

/** Escolha do usuário: aplicar o novo programa (guardando cópias) ou manter as fichas atuais. */
export function chooseProgramUpdate(mode: Exclude<ProgramUpdateMode, 'auto'>): Promise<ProgramUpdateResult> {
  return applyProgramUpdate(db, mode);
}
