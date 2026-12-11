// UniPilot server entry point (Hostinger "Entry file": server.js).

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadData } from './src/data.js';
import { loadStaticFiles } from './src/http.js';
import { createAi } from './src/ai.js';
import { createApp } from './src/app.js';

const root = import.meta.dirname;

// Local development reads .env; on Hostinger the variables come from hPanel.
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const intFrom = (value, fallback) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback);

const data = loadData(join(root, 'data'));
const ai = createAi({
  apiKey: env.ANTHROPIC_API_KEY?.trim() || undefined,
  model: env.ANTHROPIC_MODEL?.trim() || 'claude-opus-5-5',
  dailyLimit: intFrom(env.AI_DAILY_LIMIT, 200),
  catalogIds: data.catalog.courses.map((c) => c.id)
});

const handler = createApp({
  data,
  ai,
  staticFiles: loadStaticFiles(join(root, 'public')),
  trustProxy: env.TRUST_PROXY === 'true',
  siteOrigins: (env.SITE_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  limits: { aiPer10Min: intFrom(env.AI_REQUESTS_PER_10_MIN, 8) }
});

const port = intFrom(env.PORT, 4317);
// `npm run dev` passes --local so the dev server is reachable from this computer only.
const host = env.HOST?.trim() || (process.argv.includes('--local') ? '127.0.0.1' : undefined);
const server = createServer(handler);
server.requestTimeout = 90_000;
server.headersTimeout = 15_000;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`Port ${port} is already in use. Stop the other process or set PORT in .env.`);
  else console.error(err);
  process.exit(1);
});

server.listen(port, host, () => {
  if (host === '127.0.0.1') console.log(`UniPilot running at http://unipilot.localhost:${port}`);
  else console.log(`UniPilot listening on ${host ?? 'all interfaces'}, port ${port}`);
  console.log(ai.configured ? `AI: on (${ai.model})` : 'AI: off (set ANTHROPIC_API_KEY to turn on Claude-written text)');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
