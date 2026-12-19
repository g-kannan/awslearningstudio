/**
 * Shared helpers for turning form parameters into runnable Python / CLI text.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'samples');

/** Absolute path of a bundled sample file (forward slashes: valid for Python, the CLI and Windows alike). */
export function sampleFile(rel) {
  return path.join(SAMPLES_DIR, rel).replace(/\\/g, '/');
}

/** Quick-pick chips for a text field: [[relative path, label], ...] -> [{label, value}]. */
export function sampleChips(items) {
  return items.map(([rel, label]) => ({ label, value: sampleFile(rel) }));
}

/** Mumbai (ap-south-1) list-price hint shown beside a call: `short` is the chip, `note` the tooltip. */
export const cost = (short, note = '') => ({ short, note });

/** Python string literal (triple-quoted when multi-line, so prompts stay readable). */
export function pyStr(s) {
  const str = String(s ?? '');
  if (!str.includes('\n')) return JSON.stringify(str);
  const escaped = str.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"').replace(/"$/, '\\"');
  return `"""${escaped}"""`;
}

/** Quote one argument for a bash-style command line (the runner tokenizes it itself). */
export function shArg(s) {
  const str = String(s);
  if (/^[\w@%+=:,./-]+$/.test(str)) return str;
  return `'${str.replace(/'/g, `'\\''`)}'`;
}

/** Compact JSON, quoted for the command line. */
export function shJson(value) {
  return shArg(JSON.stringify(value));
}

/** Join CLI words into a readable multi-line command using `\` continuations. */
export function cliLines(lines) {
  return lines.join(' \\\n  ');
}

/** Python preamble: imports plus a boto3 session using the CLI profile from .env. */
export function pySession(ctx, { client, extraImports = [] }) {
  const imports = ['import json', ...extraImports, 'import boto3'].join('\n');
  const args = [];
  if (ctx.profile) args.push(`profile_name=${JSON.stringify(ctx.profile)}`);
  args.push(`region_name=${JSON.stringify(ctx.region)}`);
  return `${imports}

# Credentials come from your AWS CLI profile (~/.aws/config, SSO cache, ...).
session = boto3.Session(${args.join(', ')})
${client.var} = session.client(${JSON.stringify(client.service)})
`;
}

/** Add `--profile` / `--region` / `--output json` the way you would type them. */
export function cliCommon(ctx, { output = true } = {}) {
  const out = [];
  if (output) out.push('--output json');
  if (ctx.profile) out.push(`--profile ${shArg(ctx.profile)}`);
  out.push(`--region ${shArg(ctx.region)}`);
  return out;
}

/** Normalize raw form input against a field list: defaults, coercion, clamping. */
export function normalizeParams(fields, input = {}) {
  const out = {};
  for (const f of fields) {
    let v = input[f.name];
    if (v === undefined || v === null || v === '') v = f.default;
    if (f.type === 'number' || f.type === 'range') {
      v = Number(v);
      if (!Number.isFinite(v)) v = Number(f.default);
      if (f.min !== undefined) v = Math.max(f.min, v);
      if (f.max !== undefined) v = Math.min(f.max, v);
    } else if (f.type === 'checkbox') {
      v = v === true || v === 'true';
    } else {
      v = String(v ?? '');
    }
    out[f.name] = v;
  }
  return out;
}

/** Region prefix used by cross-region inference profile IDs. */
export function inferenceProfilePrefix(region = '') {
  if (region.startsWith('us-gov-')) return 'us-gov.';
  if (region.startsWith('us-')) return 'us.';
  if (region.startsWith('eu-')) return 'eu.';
  if (region.startsWith('ap-')) return 'apac.';
  return ''; // other regions: pick an ID from the model picker
}
