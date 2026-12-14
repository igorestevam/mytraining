import { db, initDatabase, resetInitState } from '@/db';

export async function freshDb(): Promise<void> {
  db.close();
  await db.delete();
  resetInitState();
  await initDatabase();
}

export const SETTINGS = { automaticRestTimer: true, defaultRestSeconds: 120 };
