const { execFileSync } = require('node:child_process');
const target = process.env.SMOKE_BASE_URL ?? 'http://localhost';
const parsed = new URL(target);
if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname))
  throw new Error('smoke-local refuses non-local targets.');
const health = execFileSync('curl', ['-fsS', `${target.replace(/\/$/, '')}/api/health`], {
  encoding: 'utf8',
}).trim();
console.log(JSON.stringify({ target, health }));
