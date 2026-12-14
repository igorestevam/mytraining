/** Identificador único (UUID v4 quando disponível). */
export function createId(prefix = ''): string {
  const c = globalThis.crypto;
  const uuid =
    c && typeof c.randomUUID === 'function'
      ? c.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${uuid}` : uuid;
}
