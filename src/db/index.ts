import { MyTrainingDB } from './schema';
import { ensureSeeded } from './seed';

/** Instância única do banco local (IndexedDB). */
export const db = new MyTrainingDB();

let readyPromise: Promise<void> | null = null;

/** Abre o banco, aplica migrações e garante os dados padrão. Seguro para chamar várias vezes. */
export function initDatabase(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      await db.open();
      await ensureSeeded(db);
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

export function resetInitState(): void {
  readyPromise = null;
}

export { MyTrainingDB };
