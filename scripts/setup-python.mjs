/**
 * Runs after `npm install`: uses uv to create ./.venv with the dependencies in
 * pyproject.toml (boto3), so the Python examples work without touching your
 * global Python. Never fails the install; if anything goes wrong the studio
 * explains it in the UI instead.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = (m) => console.log(`[python setup] ${m}`);

function main() {
  if (process.env.SKIP_PYTHON_SETUP) return say('skipped (SKIP_PYTHON_SETUP is set)');

  const uv = spawnSync('uv', ['--version'], { encoding: 'utf8', windowsHide: true });
  if (uv.error || uv.status !== 0) {
    return say(
      'uv not found, so the Python examples are disabled (the AWS CLI examples still work). ' +
        'Install uv (https://docs.astral.sh/uv/getting-started/installation/), then run `npm run setup:python`.',
    );
  }

  say(`${uv.stdout.trim()}: running \`uv sync\` ...`);
  const sync = spawnSync('uv', ['sync'], { cwd: root, stdio: 'inherit', windowsHide: true });
  say(
    sync.status === 0
      ? 'done: .venv is ready (boto3 installed)'
      : '`uv sync` failed (offline?). Fix the error above and run `npm run setup:python`.',
  );
}

try {
  main();
} catch (e) {
  console.log(`[python setup] skipped: ${e.message}`);
}
