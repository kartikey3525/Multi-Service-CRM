declare const migration: {
  up(db: unknown): Promise<void>;
  down?(db: unknown): Promise<void>;
};
export = migration;
