import bedrock from './bedrock/index.js';
import comprehend from './comprehend.js';
import rekognition from './rekognition.js';
import textract from './textract.js';
import transcribe from './transcribe.js';
import { inferenceProfilePrefix, normalizeParams } from './helpers.js';

/**
 * Service registry. To add a service, create a module like bedrock-runtime.js
 * and add it to this list. Each service is { id, name, operations: [...] } and
 * each operation provides `fields(ctx)`, `python(ctx, params)` and
 * `cli(ctx, params)` (or `cli: null` plus a `cliNote`).
 */
const SERVICES = [bedrock, comprehend, rekognition, textract, transcribe];

/** ctx = what code generators need to know about the environment. */
export function makeContext(cfg, region) {
  return {
    profile: cfg.profile,
    region,
    defaultModel: cfg.modelId ?? `${inferenceProfilePrefix(region)}amazon.nova-lite-v1:0`,
  };
}

/** JSON-safe description of everything the UI needs (no functions). */
export function describeServices(ctx) {
  return SERVICES.map((s) => ({
    id: s.id,
    name: s.name,
    short: s.short ?? s.name,
    description: s.description,
    docs: s.docs,
    tabs: s.tabs ?? null,
    variants: s.variants ?? null,
    modelPresets: s.modelPresets?.(ctx) ?? [],
    operations: s.operations.map((op) => ({
      id: op.id,
      title: op.title,
      api: op.api,
      summary: op.summary,
      tab: op.tab ?? null,
      variant: op.variant ?? null,
      label: op.label ?? op.title,
      streaming: !!op.streaming,
      annotate: !!op.annotate,
      cost: op.cost ?? null,
      iam: op.iam,
      docs: op.docs,
      cliDocs: op.cliDocs,
      concepts: op.concepts ?? [],
      tryThis: op.tryThis ?? [],
      cliSupported: !!op.cli,
      cliNote: op.cliNote,
      fields: op.fields(ctx),
    })),
  }));
}

export function getService(id) {
  return SERVICES.find((s) => s.id === id);
}

/** Build the Python and CLI text for an operation from raw form values. */
export function generate(serviceId, opId, rawParams, ctx) {
  const service = getService(serviceId);
  const op = service?.operations.find((o) => o.id === opId);
  if (!op) return null;
  const params = normalizeParams(op.fields(ctx), rawParams);
  return {
    params,
    python: op.python(ctx, params),
    cli: op.cli ? op.cli(ctx, params) : null,
  };
}
