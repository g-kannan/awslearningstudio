import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { ENV_PATH, ROOT, loadConfig } from './config.js';
import {
  capture,
  childEnv,
  detectAwsCli,
  detectPython,
  execute,
  resolveRegion,
  whoAmI,
} from './runner.js';
import { describeServices, generate, getService, makeContext } from './services/index.js';

const startupConfig = loadConfig();
const PORT = startupConfig.port;
const HOST = '127.0.0.1';
const DEV = process.argv.includes('--dev'); // set by `npm run dev`: live reload for the browser
const BOOT_ID = crypto.randomUUID(); // changes on every (re)start so open pages know the server restarted
const TOKEN = crypto.randomUUID(); // proves a request comes from the page this server served

const app = express();
app.disable('x-powered-by');

/* ---- Security: this server can run code, so it only talks to its own page ---- */
const allowedHosts = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`]);
app.use((req, res, next) => {
  if (!allowedHosts.has(req.headers.host ?? '')) {
    return res.status(403).json({ error: 'Forbidden host', code: 'bad-host' });
  }
  const origin = req.headers.origin;
  if (origin) {
    let host = '';
    try {
      host = new URL(origin).host;
    } catch {
      /* fall through */
    }
    if (!allowedHosts.has(host)) return res.status(403).json({ error: 'Forbidden origin', code: 'bad-origin' });
  }
  next();
});

const requireToken = (req, res, next) => {
  if (req.get('x-studio-token') !== TOKEN) {
    return res.status(403).json({ error: 'Missing or stale session token. Reload the page.', code: 'bad-token' });
  }
  next();
};

app.use(express.json({ limit: '256kb' }));
const PUBLIC_DIR = path.join(ROOT, 'public');
const GUIDES_DIR = path.join(ROOT, 'visual-guides', 'aip-c01');
app.use(express.static(PUBLIC_DIR, { etag: false, maxAge: 0 }));
app.use('/visual-guides/aip-c01', express.static(GUIDES_DIR, { etag: false, maxAge: 0, index: false }));

/* ---- Dev only: tell open pages to reload when the UI, .env or the server changes ---- */
if (DEV) {
  const clients = new Set();
  app.get('/api/dev/reload', (req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write('retry: 500\n');
    res.write(`data: ${JSON.stringify({ type: 'hello', bootId: BOOT_ID })}\n\n`);
    clients.add(res);
    res.on('close', () => clients.delete(res));
  });
  let timer;
  const notify = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const c of clients) c.write(`data: ${JSON.stringify({ type: 'reload' })}\n\n`);
    }, 120);
  };
  try {
    fs.watch(PUBLIC_DIR, { recursive: true }, notify);
    if (fs.existsSync(GUIDES_DIR)) fs.watch(GUIDES_DIR, { recursive: true }, notify);
    fs.watch(ROOT, (_event, name) => name === '.env' && notify()); // editors replace files, so watch the folder
  } catch (e) {
    console.warn(`  live reload disabled: ${e.message}`);
  }
}

/** Config + resolved region, shared by most handlers. */
async function context() {
  const cfg = loadConfig();
  const region = await resolveRegion(cfg);
  return { cfg, region, ctx: makeContext(cfg, region) };
}

/* ---- Fast bootstrap: what the UI needs to render ---- */
app.get('/api/bootstrap', async (_req, res) => {
  const { cfg, region, ctx } = await context();
  res.json({
    token: TOKEN,
    dev: DEV,
    bootId: BOOT_ID,
    config: {
      profile: cfg.profile ?? null,
      region,
      regionFromEnv: !!cfg.region,
      defaultModel: ctx.defaultModel,
      hasEnvFile: cfg.hasEnvFile,
      envPath: ENV_PATH,
      timeoutSeconds: cfg.timeoutSeconds,
      platform: process.platform,
    },
    services: describeServices(ctx),
  });
});

/* ---- Slower health checks: CLI, Python, credentials ---- */
app.get('/api/status', requireToken, async (_req, res) => {
  const { cfg, region } = await context();
  const [aws, python, identity] = await Promise.all([
    detectAwsCli(cfg),
    detectPython(cfg, { force: true }),
    whoAmI(cfg, region),
  ]);
  res.json({
    aws,
    python: {
      ok: python.ok,
      version: python.version,
      display: python.display,
      boto3: python.boto3,
      error: python.error,
    },
    identity,
  });
});

/* ---- Turn form values into code ---- */
app.post('/api/generate', async (req, res) => {
  const { serviceId, opId, params } = req.body ?? {};
  const { ctx } = await context();
  const out = generate(serviceId, opId, params, ctx);
  if (!out) return res.status(404).json({ error: 'Unknown service or operation' });
  res.json(out);
});

/* ---- Run Python or an aws command, streaming events as NDJSON ---- */
app.post('/api/run', requireToken, async (req, res) => {
  const { kind, code } = req.body ?? {};
  if (!['python', 'cli'].includes(kind) || typeof code !== 'string' || !code.trim() || code.length > 100_000) {
    return res.status(400).json({ error: 'Expected { kind: "python" | "cli", code: string }' });
  }
  const { cfg, region } = await context();

  res.writeHead(200, {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();

  const ac = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) ac.abort(); // client pressed Stop or closed the tab
  });
  const emit = (event) => {
    if (res.writable) res.write(JSON.stringify(event) + '\n');
  };

  await execute({ kind, code, cfg: { ...cfg, region }, signal: ac.signal, emit });
  res.end();
});

/* ---- Optional: list the text models this account can see ---- */
/**
 * Preview of a file the user pointed a field at (sample or their own): only images and audio, only by absolute path,
 * only with the page's token, read-only. Lets the page show a thumbnail or an audio player before running a call.
 */
const PREVIEW_TYPES = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.webm': 'audio/webm',
};
const PREVIEW_MAX_BYTES = 30 * 1024 * 1024;
app.get('/api/preview', requireToken, async (req, res) => {
  const file = String(req.query.path ?? '');
  const type = PREVIEW_TYPES[path.extname(file).toLowerCase()];
  if (!type || !path.isAbsolute(file)) return res.status(400).json({ error: 'Not a previewable image or audio file path.' });
  try {
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) throw new Error('not a file');
    if (stat.size > PREVIEW_MAX_BYTES) return res.status(413).json({ error: 'File too large to preview.' });
    res.set({ 'content-type': type, 'content-length': stat.size, 'cache-control': 'no-store' });
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.status(404).json({ error: 'File not found.' });
  }
});

app.get('/api/models/:serviceId', requireToken, async (req, res) => {
  const service = getService(req.params.serviceId);
  if (!service?.listModelsCli) return res.status(404).json({ error: 'Not supported for this service' });
  const { cfg, region } = await context();
  const env = childEnv({ ...cfg, region });
  const common = ['--region', region, ...(cfg.profile ? ['--profile', cfg.profile] : [])];
  const [fm, ip] = await Promise.all(
    service.listModelsCli.map((args) => capture('aws', [...args, ...common], { env, timeoutMs: 30000 })),
  );
  if (!fm.ok) {
    const msg = (fm.stderr || fm.error?.message || 'Failed to list models').trim().split('\n').slice(-3).join('\n');
    return res.status(502).json({ error: msg });
  }
  const parse = (r) => {
    try {
      return JSON.parse(r.stdout);
    } catch {
      return {};
    }
  };
  const models = [];
  const textIds = new Set();
  for (const m of parse(fm).modelSummaries ?? []) {
    if (m.modelLifecycle?.status && m.modelLifecycle.status !== 'ACTIVE') continue;
    textIds.add(m.modelId);
    if ((m.inferenceTypesSupported ?? []).includes('ON_DEMAND')) {
      models.push({ id: m.modelId, label: `${m.providerName} ${m.modelName}`, kind: 'model' });
    }
  }
  if (ip.ok) {
    for (const p of parse(ip).inferenceProfileSummaries ?? []) {
      if (p.status && p.status !== 'ACTIVE') continue;
      const covers = (p.models ?? []).some((m) => textIds.has(String(m.modelArn).split('/').pop()));
      if (covers) models.push({ id: p.inferenceProfileId, label: p.inferenceProfileName, kind: 'profile' });
    }
  }
  models.sort((a, b) => a.id.localeCompare(b.id));
  res.json({ region, models });
});

/**
 * Which of this account's models support a capability? Some calls (e.g. CountTokens) only work for a few
 * models and there's no API that says which, so we try each candidate once with a tiny request.
 * A service describes the probe in `capabilities` (see services/bedrock/index.js).
 */
app.get('/api/models/:serviceId/supports/:capability', requireToken, async (req, res) => {
  const cap = getService(req.params.serviceId)?.capabilities?.[req.params.capability];
  if (!cap) return res.status(404).json({ error: 'Unknown capability' });
  const { cfg, region } = await context();
  const env = childEnv({ ...cfg, region });
  const common = ['--region', region, ...(cfg.profile ? ['--profile', cfg.profile] : [])];

  const list = await capture('aws', ['bedrock', 'list-foundation-models', '--by-provider', cap.provider, '--output', 'json', ...common], { env, timeoutMs: 30000 });
  if (!list.ok) {
    const msg = (list.stderr || list.error?.message || 'Failed to list models').trim().split('\n').slice(-3).join('\n');
    return res.status(502).json({ error: msg });
  }
  let candidates = [];
  try {
    // Include LEGACY models too: they are not recommended for new work but often still work, and a probe should test what works.
    candidates = (JSON.parse(list.stdout).modelSummaries ?? []).filter((m) => m.modelLifecycle?.status !== 'EOL');
  } catch {
    /* handled below as an empty list */
  }

  const supported = [];
  const errors = [];
  let unsupported = 0;
  let next = 0;
  const worker = async () => {
    while (next < candidates.length) {
      const m = candidates[next++];
      const r = await capture('aws', [...cap.probeArgs(m.modelId), ...common], { env, timeoutMs: 30000 });
      if (r.ok) supported.push({ id: m.modelId, label: `${m.providerName} ${m.modelName}`, kind: 'model' });
      else if (cap.unsupportedPattern.test(r.stderr)) unsupported++;
      else errors.push({ id: m.modelId, message: r.stderr.trim().split('\n').pop() });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker)); // a few at a time keeps us under throttling limits
  supported.sort((a, b) => a.id.localeCompare(b.id));
  res.json({ region, provider: cap.provider, checked: candidates.length, supported, unsupported, errors });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

const server = app.listen(PORT, HOST, () => {
  console.log('');
  console.log('  AWS Learning Studio');
  console.log(`  -> http://localhost:${PORT}`);
  console.log(
    `  profile: ${startupConfig.profile ?? '(default credential chain)'}   region: ${startupConfig.region ?? '(from profile)'}`,
  );
  if (DEV) console.log('  dev mode: the browser reloads itself when you edit public/, .env or server code');
  if (!startupConfig.hasEnvFile) console.log('  tip: copy .env.example to .env to set your profile and region');
  console.log('');
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} is already in use. Set a different PORT in .env.\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
