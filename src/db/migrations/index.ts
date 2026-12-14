import type Dexie from 'dexie';

/**
 * Histórico de versões do banco. NUNCA altere uma versão já publicada:
 * adicione uma nova versão com .upgrade() para transformar os dados existentes.
 * O Dexie aplica as versões em sequência e preserva os dados (RN17).
 */
export const SCHEMA_VERSIONS = [
  {
    version: 1,
    stores: {
      exercises: 'id, name, primaryMuscle, *equipment, category, archived, mediaId',
      media: 'id, exerciseId',
      mediaBlobs: 'id',
      templates: 'id, phaseId',
      phases: 'id, order',
      schedule: 'id, phaseId, weekday, [phaseId+weekday]',
      overrides: 'date',
      sessions: 'id, status, workoutDate, workoutTemplateId, phaseId, finishedAt, startedAt',
      settings: 'id',
      meta: 'key',
    },
  },
] as const;

export const CURRENT_DB_VERSION = SCHEMA_VERSIONS[SCHEMA_VERSIONS.length - 1].version;

export function applyMigrations(db: Dexie): void {
  for (const v of SCHEMA_VERSIONS) {
    db.version(v.version).stores({ ...v.stores });
  }
  // Exemplo para versões futuras:
  // db.version(2).stores({...}).upgrade(async (tx) => {
  //   await tx.table('exercises').toCollection().modify((e) => { e.novoCampo ??= valorPadrao; });
  // });
}
