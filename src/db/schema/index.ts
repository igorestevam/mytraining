import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  Exercise,
  ExerciseMedia,
  MediaBlobRecord,
  MetaRecord,
  ScheduleOverride,
  TrainingPhase,
  UserSettings,
  WeeklySchedule,
  WorkoutSession,
  WorkoutTemplate,
} from '@/types';
import { applyMigrations } from '../migrations';

export const DB_NAME = 'mytraining';

export class MyTrainingDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  media!: EntityTable<ExerciseMedia, 'id'>;
  mediaBlobs!: EntityTable<MediaBlobRecord, 'id'>;
  templates!: EntityTable<WorkoutTemplate, 'id'>;
  phases!: EntityTable<TrainingPhase, 'id'>;
  schedule!: EntityTable<WeeklySchedule, 'id'>;
  overrides!: Table<ScheduleOverride, string>;
  sessions!: EntityTable<WorkoutSession, 'id'>;
  settings!: EntityTable<UserSettings, 'id'>;
  meta!: Table<MetaRecord, string>;

  constructor(name = DB_NAME) {
    super(name);
    applyMigrations(this);
  }
}

export const ALL_TABLES = [
  'exercises',
  'media',
  'mediaBlobs',
  'templates',
  'phases',
  'schedule',
  'overrides',
  'sessions',
  'settings',
  'meta',
] as const;

export type TableName = (typeof ALL_TABLES)[number];
