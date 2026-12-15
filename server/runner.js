import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { ROOT } from './config.js';

const IS_WIN = process.platform === 'win32';
/** Project-local virtualenv created by `npm install` (see scripts/setup-python.mjs). */
const VENV_PYTHON = path.join(ROOT, '.venv', IS_WIN ? 'Scripts' : 'bin', IS_WIN ? 'python.exe' : 'python');

/* -------------------------------------------------------------------------- */
/* Command-line tokenizer                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Split a bash-style command line into argv WITHOUT involving a shell, so the
 * same `aws ... --body '{"a":1}'` text works on Windows, macOS and Linux.
 * Supports 'single', "double" quotes, backslash escapes, `\<newline>` line
 * continuations and `# comments`.
 */
export function tokenize(input) {
  const out = [];
  let cur = '';
  let inToken = false;
  let i = 0;
  const n = input.length;
  const push = () => {
    if (inToken) out.push(cur);
    cur = '';
    inToken = false;
  };
  while (i < n) {
    const c = input[i];
    if (c === "'") {
      const end = input.indexOf("'", i + 1);
      if (end === -1) throw new Error('Unterminated single quote in command');
      cur += input.slice(i + 1, end);
      inToken = true;
      i = end + 1;
    } else if (c === '"') {
      i++;
      inToken = true;
      let closed = false;
      while (i < n) {
        const d = input[i];
        if (d === '"') {
          closed = true;
          i++;
          break;
        }
        if (d === '\\' && i + 1 < n && '"\\$`'.includes(input[i + 1])) {
          cur += input[i + 1];
          i += 2;
        } else if (d === '\\' && input[i + 1] === '\n') {
          i += 2;
        } else {
          cur += d;
          i++;
        }
      }
      if (!closed) throw new Error('Unterminated double quote in command');
    } else if (c === '\\') {
      const next = input[i + 1];
      if (next === '\n') i += 2;
      else if (next === '\r' && input[i + 2] === '\n') i += 3;
      else if (next === undefined) i++;
      else {
        cur += next;
        inToken = true;
        i += 2;
      }
    } else if (c === '#' && !inToken) {
      while (i < n && input[i] !== '\n') i++;
    } else if (/\s/.test(c)) {
      push();
      i++;
    } else {
      cur += c;
      inToken = true;
      i++;
    }
  }
  push();
  return out;
}

/* -------------------------------------------------------------------------- */
/* Process helpers                                                             */
/* -------------------------------------------------------------------------- */

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (IS_WIN) {
    // Kills the whole tree (the AWS CLI launcher may have children).
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).on('error', () => {});
  } else {
    child.kill('SIGTERM');
  }
}

/**
 * Run a process (no shell), forwarding decoded output through callbacks.
 * Resolves with { code, signal, timedOut, aborted, error }.
 */
export function runProcess({ cmd, args, cwd, env, timeoutMs, signal, onStdout, onStderr }) {
  return new Promise((resolve) => {
    let child;
    let timedOut = false;
    let aborted = false;
    let settled = false;
    let timer;
    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({ timedOut, aborted, ...result });
    };
    const onAbort = () => {
      aborted = true;
      killTree(child);
    };
    try {
      child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (error) {
      done({ code: null, signal: null, error });
      return;
    }
    const outDec = new StringDecoder('utf8');
    const errDec = new StringDecoder('utf8');
    child.stdout.on('data', (b) => onStdout?.(outDec.write(b)));
    child.stderr.on('data', (b) => onStderr?.(errDec.write(b)));
    child.on('error', (error) => done({ code: null, signal: null, error }));
    child.on('close', (code, sig) => {
      const o = outDec.end();
      const e = errDec.end();
      if (o) onStdout?.(o);
      if (e) onStderr?.(e);
      done({ code, signal: sig });
    });
    if (timeoutMs) {
      timer = setTimeout(() => {
        timedOut = true;
        killTree(child);
      }, timeoutMs);
    }
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/** Run a short command and collect its output. Never rejects. */
export async function capture(cmd, args, { env, timeoutMs = 15000, cwd } = {}) {
  let stdout = '';
  let stderr = '';
  const res = await runProcess({
    cmd,
    args,
    env,
    cwd,
    timeoutMs,
    onStdout: (s) => (stdout += s),
    onStderr: (s) => (stderr += s),
  });
  return { ...res, stdout, stderr, ok: res.code === 0 && !res.error && !res.timedOut };
}

/* -------------------------------------------------------------------------- */
/* Environment for child processes                                             */
/* -------------------------------------------------------------------------- */

export function childEnv(cfg) {
  const env = { ...process.env };
  if (cfg.profile) env.AWS_PROFILE = cfg.profile;
  else delete env.AWS_PROFILE;
  if (cfg.region) {
    env.AWS_REGION = cfg.region;
    env.AWS_DEFAULT_REGION = cfg.region;
  }
  Object.assign(env, {
    AWS_PAGER: '', // never block on a pager
    AWS_CLI_OUTPUT_ENCODING: 'utf-8',
    AWS_CLI_FILE_ENCODING: 'utf-8',
    PYTHONUNBUFFERED: '1', // stream output as it is produced
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
  });
  return env;
}

/* -------------------------------------------------------------------------- */
/* Tool detection                                                              */
/* -------------------------------------------------------------------------- */

export async function detectAwsCli(cfg) {
  const r = await capture('aws', ['--version'], { env: childEnv(cfg), timeoutMs: 10000 });
  if (!r.ok) return { ok: false, error: 'AWS CLI not found on PATH. Install AWS CLI v2.' };
  const text = (r.stdout || r.stderr).trim();
  const m = text.match(/aws-cli\/(\S+)/);
  return { ok: true, version: m ? m[1] : text.split(/\s+/)[0] };
}

let pythonCache = { key: '', at: 0, value: null };

/** Find a working Python (and whether boto3 is importable). */
export async function detectPython(cfg, { force = false } = {}) {
  const key = cfg.pythonBin ?? '';
  if (!force && pythonCache.value && pythonCache.key === key && Date.now() - pythonCache.at < 30000) {
    return pythonCache.value;
  }
  // Each candidate is { cmd, pre: [...leading args], display }.
  const candidates = [];
  if (cfg.pythonBin) {
    if (existsSync(cfg.pythonBin)) {
      candidates.push({ cmd: cfg.pythonBin, pre: [], display: cfg.pythonBin }); // literal path (may contain spaces/backslashes)
    } else {
      try {
        const [cmd, ...pre] = tokenize(cfg.pythonBin); // e.g. "py -3"
        if (cmd) candidates.push({ cmd, pre, display: cfg.pythonBin });
      } catch {
        /* unusable PYTHON_BIN: reported below */
      }
    }
  } else {
    if (existsSync(VENV_PYTHON)) candidates.push({ cmd: VENV_PYTHON, pre: [], display: '.venv' });
    for (const c of IS_WIN ? ['python', 'py', 'python3'] : ['python3', 'python']) candidates.push({ cmd: c, pre: [], display: c });
  }
  const env = childEnv(cfg);
  let value = {
    ok: false,
    error: cfg.pythonBin
      ? `PYTHON_BIN="${cfg.pythonBin}" did not run. Check the path in .env.`
      : 'Python not found. Install uv and run `npm run setup:python` (or set PYTHON_BIN in .env).',
  };
  for (const { cmd, pre, display } of candidates) {
    const v = await capture(cmd, [...pre, '-c', 'import sys; print(sys.version.split()[0])'], {
      env,
      timeoutMs: 10000,
    });
    if (!v.ok || !/^3\.\d+/.test(v.stdout.trim())) continue;
    const b = await capture(cmd, [...pre, '-c', 'import boto3; print(boto3.__version__)'], {
      env,
      timeoutMs: 15000,
    });
    const found = {
      ok: true,
      cmd,
      pre,
      display,
      version: v.stdout.trim(),
      boto3: b.ok ? b.stdout.trim() : null,
      error: b.ok ? undefined : 'boto3 is not installed for this Python. Run `npm run setup:python` (uv sync), or install boto3 into PYTHON_BIN.',
    };
    if (!value.ok || found.boto3) value = found; // keep the first working Python, but prefer one that has boto3
    if (found.boto3) break;
  }
  pythonCache = { key, at: Date.now(), value };
  return value;
}

let regionCache = new Map();

/** Region from .env, else from the profile's config (`aws configure get region`). */
export async function resolveRegion(cfg) {
  if (cfg.region) return cfg.region;
  const key = cfg.profile ?? '';
  const hit = regionCache.get(key);
  if (hit && Date.now() - hit.at < 30000) return hit.value;
  const args = ['configure', 'get', 'region'];
  if (cfg.profile) args.push('--profile', cfg.profile);
  const r = await capture('aws', args, { env: childEnv({ ...cfg, region: undefined }), timeoutMs: 8000 });
  const value = r.ok && r.stdout.trim() ? r.stdout.trim() : 'us-east-1';
  regionCache.set(key, { at: Date.now(), value });
  return value;
}

export async function whoAmI(cfg, region) {
  const args = ['sts', 'get-caller-identity', '--output', 'json', '--region', region];
  if (cfg.profile) args.push('--profile', cfg.profile);
  const r = await capture('aws', args, { env: childEnv({ ...cfg, region }), timeoutMs: 20000 });
  if (!r.ok) {
    const msg = (r.stderr || r.stdout || r.error?.message || 'unknown error').trim();
    return { ok: false, error: msg.split('\n').slice(-3).join('\n') };
  }
  try {
    const j = JSON.parse(r.stdout);
    return { ok: true, account: j.Account, arn: j.Arn, userId: j.UserId };
  } catch {
    return { ok: false, error: 'Could not parse sts get-caller-identity output' };
  }
}

/* -------------------------------------------------------------------------- */
/* Executing a lesson run                                                      */
/* -------------------------------------------------------------------------- */

const MAX_FILE_BYTES = 256 * 1024;

async function collectFiles(dir) {
  const files = [];
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const e of entries.slice(0, 20)) {
    if (!e.isFile() || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    try {
      const stat = await fs.stat(full);
      const buf = await fs.readFile(full);
      const binary = buf.subarray(0, 4096).includes(0);
      files.push({
        name: e.name,
        size: stat.size,
        binary,
        truncated: stat.size > MAX_FILE_BYTES,
        content: binary ? '' : buf.subarray(0, MAX_FILE_BYTES).toString('utf8'),
      });
    } catch {
      /* ignore unreadable file */
    }
  }
  return files;
}

/**
 * Execute Python source or an `aws ...` command line in a throwaway working
 * directory. Emits NDJSON-able events through `emit`.
 */
export async function execute({ kind, code, cfg, signal, emit }) {
  const started = Date.now();
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'awsstudio-run-'));
  let scriptDir;
  const finish = async (extra) => {
    emit({ type: 'files', files: await collectFiles(workDir) });
    emit({ type: 'exit', durationMs: Date.now() - started, ...extra });
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    if (scriptDir) await fs.rm(scriptDir, { recursive: true, force: true }).catch(() => {});
  };
  const fail = (message) => {
    emit({ type: 'stderr', data: message + '\n' });
    return finish({ code: null, error: message });
  };

  try {
    const env = childEnv({ ...cfg, region: cfg.region });
    let cmd;
    let args;
    let display;

    if (kind === 'python') {
      const py = await detectPython(cfg);
      if (!py.ok) return await fail(py.error);
      scriptDir = await fs.mkdtemp(path.join(os.tmpdir(), 'awsstudio-py-'));
      const script = path.join(scriptDir, 'lesson.py');
      await fs.writeFile(script, code, 'utf8');
      cmd = py.cmd;
      args = [...py.pre, '-u', script];
      display = `${py.display} lesson.py`;
    } else if (kind === 'cli') {
      let argv;
      try {
        argv = tokenize(code);
      } catch (e) {
        return await fail(e.message);
      }
      if (argv[0] !== 'aws') return await fail('Only `aws ...` commands can be run here (the command must start with "aws").');
      cmd = 'aws';
      args = argv.slice(1);
      display = 'aws ' + args.map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : JSON.stringify(a))).join(' ');
    } else {
      return await fail(`Unknown run kind: ${kind}`);
    }

    emit({ type: 'start', kind, command: display });
    const res = await runProcess({
      cmd,
      args,
      cwd: workDir,
      env,
      signal,
      timeoutMs: cfg.timeoutSeconds * 1000,
      onStdout: (data) => emit({ type: 'stdout', data }),
      onStderr: (data) => emit({ type: 'stderr', data }),
    });
    if (res.error) {
      const msg = res.error.code === 'ENOENT' ? `Could not start "${cmd}": not found on PATH.` : `Could not start "${cmd}": ${res.error.message}`;
      emit({ type: 'stderr', data: msg + '\n' });
    }
    if (res.timedOut) emit({ type: 'stderr', data: `\nStopped: exceeded RUN_TIMEOUT_SECONDS (${cfg.timeoutSeconds}s).\n` });
    await finish({ code: res.code, signal: res.signal, timedOut: res.timedOut, aborted: res.aborted });
  } catch (e) {
    await fail(`Internal error: ${e.message}`);
  }
}
