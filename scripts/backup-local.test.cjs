const assert = require('node:assert/strict');
const test = require('node:test');
const {
  validateBackupConfig,
  buildBackupCommand,
  buildRestoreCommand,
} = require('./backup-local.cjs');

test('M10-08 requires explicit local backup inputs and refuses missing values', () => {
  assert.throws(() => validateBackupConfig({}), /MONGODB_URI/);
  assert.throws(
    () => validateBackupConfig({ MONGODB_URI: 'mongodb://local', BACKUP_ENCRYPTION_KEY: 'short' }),
    /32 characters/,
  );
  assert.doesNotThrow(() =>
    validateBackupConfig({
      MONGODB_URI: 'mongodb://local',
      BACKUP_ENCRYPTION_KEY: 'x'.repeat(32),
      BACKUP_ARCHIVE: '/tmp/crm.archive.enc',
    }),
  );
});

test('M10-08 builds redacted-tool commands without exposing secrets', () => {
  const config = {
    MONGODB_URI: 'mongodb://local',
    BACKUP_ENCRYPTION_KEY: 'x'.repeat(32),
    BACKUP_ARCHIVE: '/tmp/crm.archive.enc',
  };
  const backup = buildBackupCommand(config);
  const restore = buildRestoreCommand({ ...config, RESTORE_URI: 'mongodb://restore' });
  assert.deepEqual(backup.command, 'mongodump');
  assert.equal(backup.args.includes('--uri=mongodb://local'), true);
  assert.equal(
    backup.args.some((arg) => arg.includes('xxxx')),
    false,
  );
  assert.equal(restore.command, 'mongorestore');
  assert.equal(restore.args.includes('--uri=mongodb://restore'), true);
});
