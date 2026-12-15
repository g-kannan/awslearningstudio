import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ENV_PATH = path.join(ROOT, '.env');

/** Read .env fresh each time so edits apply without restarting the server. */
function readDotEnv() {
  try {
    return parseEnv(fs.readFileSync(ENV_PATH, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Settings come from .env first, then real environment variables.
 * (.env wins on purpose: a stray AWS_PROFILE in your shell shouldn't silently
 * override what the studio header says it is using.)
 */
export function loadConfig() {
  const file = readDotEnv();
  const get = (key) => {
    const v = (file[key] ?? process.env[key] ?? '').toString().trim();
    return v || undefined;
  };
  const timeout = Number(get('RUN_TIMEOUT_SECONDS'));
  return {
    profile: get('AWS_PROFILE'),
    region: get('AWS_REGION') ?? get('AWS_DEFAULT_REGION'),
    modelId: get('BEDROCK_MODEL_ID'),
    pythonBin: get('PYTHON_BIN'),
    port: Number(get('PORT')) || 3000,
    timeoutSeconds: Number.isFinite(timeout) && timeout > 0 ? timeout : 120,
    hasEnvFile: fs.existsSync(ENV_PATH),
  };
}
