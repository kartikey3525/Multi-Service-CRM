const fs = require('node:fs');
const path = require('node:path');

function loadSchedule(file = path.join(__dirname, '..', 'ops', 'backup.schedule.json')) {
  const schedule = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (schedule.frequency !== 'daily' || schedule.cron !== '0 2 * * *')
    throw new Error('Backup schedule must run daily at 02:00.');
  if (!Number.isSafeInteger(schedule.retentionDays) || schedule.retentionDays !== 14)
    throw new Error('Backup retention must be exactly 14 days.');
  if (schedule.encryptionKeyEnv !== 'BACKUP_ENCRYPTION_KEY')
    throw new Error('Backup encryption key must be supplied by BACKUP_ENCRYPTION_KEY.');
  return schedule;
}

function retentionCutoff(now = new Date(), retentionDays = 14) {
  if (!Number.isSafeInteger(retentionDays) || retentionDays < 1)
    throw new Error('Invalid retention period.');
  return new Date(now.getTime() - retentionDays * 86_400_000);
}

if (require.main === module) console.log(JSON.stringify(loadSchedule()));
module.exports = { loadSchedule, retentionCutoff };
