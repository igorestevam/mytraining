/**
 * Armazenamento persistente e estimativas (navigator.storage), com degradação segura
 * em navegadores sem suporte. O navegador pode negar a persistência e o iOS pode
 * remover dados locais em algumas circunstâncias — por isso os backups.
 */

export class StorageFullError extends Error {
  constructor() {
    super(
      'Não há espaço suficiente no armazenamento do aparelho. Nenhum dado existente foi alterado. Libere espaço ou remova vídeos e tente novamente.',
    );
    this.name = 'StorageFullError';
  }
}

export function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; inner?: unknown; message?: string; code?: number };
  if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22) return true;
  if (e.inner) return isQuotaError(e.inner);
  return typeof e.message === 'string' && /quota/i.test(e.message);
}

export interface StorageInfo {
  supported: boolean;
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!s) return { supported: false, persisted: null, usage: null, quota: null };
  let persisted: boolean | null = null;
  let usage: number | null = null;
  let quota: number | null = null;
  try {
    if (typeof s.persisted === 'function') persisted = await s.persisted();
  } catch {
    persisted = null;
  }
  try {
    if (typeof s.estimate === 'function') {
      const est = await s.estimate();
      usage = est.usage ?? null;
      quota = est.quota ?? null;
    }
  } catch {
    /* estimativa indisponível */
  }
  return { supported: true, persisted, usage, quota };
}

/** Solicita armazenamento persistente. Retorna null quando a API não existe. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!s || typeof s.persist !== 'function') return null;
  try {
    if (typeof s.persisted === 'function' && (await s.persisted())) return true;
    return await s.persist();
  } catch {
    return false;
  }
}

/** Verifica se há espaço estimado para `bytes` adicionais (true quando não é possível estimar). */
export async function hasSpaceFor(bytes: number): Promise<{ ok: boolean; available: number | null }> {
  const info = await getStorageInfo();
  if (info.quota === null || info.usage === null) return { ok: true, available: null };
  const available = Math.max(0, info.quota - info.usage);
  return { ok: available > bytes * 1.1, available };
}
