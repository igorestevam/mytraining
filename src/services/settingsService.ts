import { db, resetInitState, initDatabase } from '@/db';
import type { UserSettings } from '@/types';

export async function updateSettings(patch: Partial<Omit<UserSettings, 'id' | 'createdAt'>>): Promise<void> {
  await db.settings.update('user', { ...patch, updatedAt: Date.now() });
}

/**
 * Apaga TODOS os dados locais (exercícios, fichas, históricos, vídeos e ajustes)
 * e recria os dados padrão. Exige confirmação reforçada na interface.
 */
export async function deleteAllData(): Promise<void> {
  db.close();
  await db.delete();
  resetInitState();
  await initDatabase();
}
