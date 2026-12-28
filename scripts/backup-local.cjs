const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function validateBackupConfig(env) {
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
  if (!env.BACKUP_ENCRYPTION_KEY || env.BACKUP_ENCRYPTION_KEY.length < 32)
    throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters.');
  if (!env.BACKUP_ARCHIVE) throw new Error('BACKUP_ARCHIVE is required.');
  return env;
}

function buildBackupCommand(env) {
  validateBackupConfig(env);
  return {
    command: 'mongodump',
    args: ['--uri=' + env.MONGODB_URI, '--archive', '--gzip'],
  };
}

function buildRestoreCommand(env) {
  validateBackupConfig(env);
  if (!env.RESTORE_URI) throw new Error('RESTORE_URI is required.');
  if (path.resolve(env.RESTORE_URI) === path.resolve(env.BACKUP_ARCHIVE))
    throw new Error('RESTORE_URI must be a Mongo URI, not the backup archive path.');
  return { command: 'mongorestore', args: ['--uri=' + env.RESTORE_URI, '--archive', '--gzip'] };
}

function run() {
  const env = validateBackupConfig(process.env);
  const archive = path.resolve(env.BACKUP_ARCHIVE);
  if (fs.existsSync(archive)) throw new Error(`Backup already exists: ${archive}`);
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  const dump = spawnSync(buildBackupCommand(env).command, buildBackupCommand(env).args, {
    encoding: 'buffer',
  });
  if (dump.status !== 0) throw new Error('mongodump failed.');
  const encrypted = spawnSync(
    'openssl',
    [
      'enc',
      '-aes-256-cbc',
      '-salt',
      '-pbkdf2',
      '-iter',
      '100000',
      '-pass',
      'env:BACKUP_ENCRYPTION_KEY',
    ],
    { input: dump.stdout, encoding: 'buffer' },
  );
  if (encrypted.status !== 0) throw new Error('Backup encryption failed.');
  fs.writeFileSync(archive, encrypted.stdout, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ backup: archive, encrypted: true }));
}

function restore() {
  const env = validateBackupConfig(process.env);
  if (!env.RESTORE_URI) throw new Error('RESTORE_URI is required.');
  const archive = path.resolve(env.BACKUP_ARCHIVE);
  if (!fs.existsSync(archive)) throw new Error(`Backup does not exist: ${archive}`);
  const decrypted = spawnSync(
    'openssl',
    [
      'enc',
      '-d',
      '-aes-256-cbc',
      '-pbkdf2',
      '-iter',
      '100000',
      '-pass',
      'env:BACKUP_ENCRYPTION_KEY',
    ],
    { input: fs.readFileSync(archive), encoding: 'buffer' },
  );
  if (decrypted.status !== 0) throw new Error('Backup decryption failed.');
  const restored = spawnSync(buildRestoreCommand(env).command, buildRestoreCommand(env).args, {
    input: decrypted.stdout,
    encoding: 'buffer',
  });
  if (restored.status !== 0) throw new Error('mongorestore failed.');
  console.log(JSON.stringify({ restored: true, archive }));
}

module.exports = { validateBackupConfig, buildBackupCommand, buildRestoreCommand };
if (require.main === module) process.argv.includes('--restore') ? restore() : run();
