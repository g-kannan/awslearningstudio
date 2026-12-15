import {
  cliCommon,
  cliLines,
  inferenceProfilePrefix,
  pySession,
  pyStr,
  shArg,
  shJson,
} from '../helpers.js';

/* -------------------------------------------------------------------------- */
/* Model families: InvokeModel bodies are model-specific                       */
/* -------------------------------------------------------------------------- */

export function modelFamily(modelId = '') {
  const id = modelId.toLowerCase();
  if (id.includes('anthropic.')) return 'anthropic';
  if (id.includes('amazon.nova')) return 'nova';
  if (id.includes('amazon.titan-text')) return 'titan';
  if (id.includes('meta.')) return 'llama';
  if (id.includes('mistral.')) return 'mistral';
  return 'unknown';
}

const FAMILY_LABEL = {
  anthropic: 'Anthropic Claude (Messages API)',
  nova: 'Amazon Nova (messages-v1)',
  titan: 'Amazon Titan Text',
  llama: 'Meta Llama',
  mistral: 'Mistral',
  unknown: 'an unrecognized model family',
};

const llamaPrompt = (p) =>
  '<|begin_of_text|>' +
  (p.system ? `<|start_header_id|>system<|end_header_id|>\n\n${p.system}<|eot_id|>` : '') +
  `<|start_header_id|>user<|end_header_id|>\n\n${p.prompt}<|eot_id|>` +
  '<|start_header_id|>assistant<|end_header_id|>\n\n';

const userText = (p) => (p.system ? `${p.system}\n\n${p.prompt}` : p.prompt);

/** The stop sequences typed in the form ("END, ###" -> ["END", "###"]); the model stops before writing one. */
export const stopList = (p) => String(p.stopSequences ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** Request body as a JS object (used for the CLI `--body`). */
function bodyObject(family, p) {
  const stops = stopList(p);
  switch (family) {
    case 'anthropic':
      return {
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: p.maxTokens,
        temperature: p.temperature,
        ...(stops.length ? { stop_sequences: stops } : {}),
        ...(p.system ? { system: p.system } : {}),
        messages: [{ role: 'user', content: [{ type: 'text', text: p.prompt }] }],
      };
    case 'nova':
      return {
        schemaVersion: 'messages-v1',
        ...(p.system ? { system: [{ text: p.system }] } : {}),
        messages: [{ role: 'user', content: [{ text: p.prompt }] }],
        inferenceConfig: { maxTokens: p.maxTokens, temperature: p.temperature, ...(stops.length ? { stopSequences: stops } : {}) },
      };
    case 'titan':
      return {
        inputText: userText(p),
        textGenerationConfig: { maxTokenCount: p.maxTokens, temperature: p.temperature, ...(stops.length ? { stopSequences: stops } : {}) },
      };
    case 'llama': // Llama's InvokeModel body has no stop-sequence setting
      return { prompt: llamaPrompt(p), max_gen_len: p.maxTokens, temperature: p.temperature };
    case 'mistral':
      return { prompt: `<s>[INST] ${userText(p)} [/INST]`, max_tokens: p.maxTokens, temperature: p.temperature, ...(stops.length ? { stop: stops } : {}) };
    default:
      return { prompt: userText(p), max_tokens: p.maxTokens, temperature: p.temperature };
  }
}

/** Converse / ConverseStream `inferenceConfig`: the same for every model, `stopSequences` included. */
const converseConfig = (p) => ({ maxTokens: p.maxTokens, temperature: p.temperature, ...(stopList(p).length ? { stopSequences: stopList(p) } : {}) });
const pyConverseConfig = (p) =>
  `{"maxTokens": max_tokens, "temperature": temperature${stopList(p).length ? ', "stopSequences": stop_sequences' : ''}}`;

/** Request body as Python source (`body = {...}`) using the variables defined above it. */
function pyBody(family, p) {
  const sys = !!p.system;
  const stop = stopList(p).length > 0;
  switch (family) {
    case 'anthropic':
      return String.raw`body = {
    "anthropic_version": "bedrock-2023-05-31",
    "max_tokens": max_tokens,
    "temperature": temperature,${stop ? '\n    "stop_sequences": stop_sequences,  # generation ends when the model writes any of these' : ''}${sys ? '\n    "system": system_prompt,' : ''}
    "messages": [
        {"role": "user", "content": [{"type": "text", "text": prompt}]},
    ],
}`;
    case 'nova':
      return String.raw`body = {
    "schemaVersion": "messages-v1",${sys ? '\n    "system": [{"text": system_prompt}],' : ''}
    "messages": [
        {"role": "user", "content": [{"text": prompt}]},
    ],
    "inferenceConfig": {"maxTokens": max_tokens, "temperature": temperature${stop ? ', "stopSequences": stop_sequences' : ''}},
}`;
    case 'titan':
      return String.raw`${sys ? 'user_text = system_prompt + "\\n\\n" + prompt' : 'user_text = prompt'}
body = {
    "inputText": user_text,
    "textGenerationConfig": {"maxTokenCount": max_tokens, "temperature": temperature${stop ? ', "stopSequences": stop_sequences' : ''}},
}`;
    case 'llama':
      return String.raw`formatted_prompt = (
    "<|begin_of_text|>"${
      sys ? '\n    "<|start_header_id|>system<|end_header_id|>\\n\\n" + system_prompt + "<|eot_id|>"' : ''
    }
    "<|start_header_id|>user<|end_header_id|>\n\n" + prompt + "<|eot_id|>"
    "<|start_header_id|>assistant<|end_header_id|>\n\n"
)
body = {"prompt": formatted_prompt, "max_gen_len": max_tokens, "temperature": temperature}${
      stop ? '\n# Note: Llama\'s InvokeModel body has no stop-sequence setting, so your stop sequences are not sent. Use Converse for that.' : ''
    }`;
    case 'mistral':
      return String.raw`${sys ? 'user_text = system_prompt + "\\n\\n" + prompt' : 'user_text = prompt'}
body = {
    "prompt": "<s>[INST] " + user_text + " [/INST]",
    "max_tokens": max_tokens,
    "temperature": temperature,${stop ? '\n    "stop": stop_sequences,' : ''}
}`;
    default:
      return String.raw`# NOTE: this model family isn't recognized, so this is a generic guess.
# Open the model's page in the Bedrock console ("API request") and copy its exact body schema.
${sys ? 'user_text = system_prompt + "\\n\\n" + prompt' : 'user_text = prompt'}
body = {"prompt": user_text, "max_tokens": max_tokens, "temperature": temperature}`;
  }
}

/** Python `extract_text(chunk)` for streamed InvokeModel chunks. */
function pyExtractText(family) {
  const body = {
    anthropic: `    if chunk.get("type") == "content_block_delta":
        return chunk["delta"].get("text", "")
    return ""`,
    nova: `    return chunk.get("contentBlockDelta", {}).get("delta", {}).get("text", "")`,
    titan: `    return chunk.get("outputText", "")`,
    llama: `    return chunk.get("generation", "")`,
    mistral: `    return "".join(o.get("text", "") for o in chunk.get("outputs", []))`,
    unknown: `    return ""  # unknown family: turn on "Show raw stream events" to see the chunk shape`,
  }[family];
  return `def extract_text(chunk):
    """Each model family streams a different chunk shape; this returns the new text."""
${body}`;
}

/* -------------------------------------------------------------------------- */
/* Shared pieces                                                               */
/* -------------------------------------------------------------------------- */

function pyVars(ctx, p, { generation = true } = {}) {
  const lines = [`MODEL_ID = ${JSON.stringify(p.modelId)}`];
  if (p.system) lines.push(`system_prompt = ${pyStr(p.system)}`);
  lines.push(`prompt = ${pyStr(p.prompt)}`);
  if (generation) lines.push(`max_tokens = ${p.maxTokens}`, `temperature = ${p.temperature}`);
  if (generation && stopList(p).length) lines.push(`stop_sequences = ${JSON.stringify(stopList(p))}  # generation ends when the model writes any of these`);
  return lines.join('\n');
}

const DEFAULT_PROMPT = 'In a few sentences, explain what Amazon Bedrock is and who it is for.';

/** Fields shared by all four calls. `group: 'prompt'` fields form the wide left column. */
function commonFields(ctx, { extra = [] } = {}) {
  return [
    {
      name: 'modelId',
      label: 'Model ID',
      type: 'model',
      default: ctx.defaultModel,
      help: 'A foundation model ID or a cross-region inference profile ID (us. / eu. / apac. / global. prefix).',
    },
    {
      name: 'system',
      label: 'System prompt',
      type: 'textarea',
      group: 'prompt',
      rows: 3,
      default: 'You are a concise, friendly AWS tutor.',
      help: 'Sets behaviour for the whole conversation. Leave empty to omit it.',
    },
    { name: 'prompt', label: 'User prompt', type: 'textarea', group: 'prompt', rows: 7, default: DEFAULT_PROMPT },
    {
      name: 'maxTokens',
      label: 'Max tokens',
      type: 'range',
      min: 1,
      max: 4096,
      step: 1,
      default: 512,
      help: 'Hard cap on generated tokens. Set it tiny to see stopReason become max_tokens.',
    },
    {
      name: 'temperature',
      label: 'Temperature',
      type: 'range',
      min: 0,
      max: 1,
      step: 0.1,
      default: 0.5,
      help: '0 = most deterministic, 1 = most varied.',
    },
    {
      name: 'stopSequences',
      label: 'Stop sequences',
      type: 'text',
      default: '',
      placeholder: 'e.g. END   (comma-separate several)',
      samples: [{ label: 'END', value: 'END' }, { label: '###', value: '###' }, { label: 'END, STOP', value: 'END, STOP' }],
      help: 'Generation ends as soon as the model writes one of these. Whether the matched text is kept and what stopReason says varies by model (Nova keeps it and says end_turn; Claude says stop_sequence). Leave empty for none.',
    },
    ...extra,
  ];
}

const showEventsField = {
  name: 'showEvents',
  label: 'Show raw stream events',
  type: 'checkbox',
  default: false,
  help: 'Print every event as it arrives instead of just the text, to see the stream protocol.',
};

const DOCS = 'https://docs.aws.amazon.com/bedrock/latest/APIReference';
const CLI_DOCS = 'https://docs.aws.amazon.com/cli/latest/reference/bedrock-runtime';

const NO_CLI_STREAMING =
  'The AWS CLI cannot call streaming operations: `aws bedrock-runtime %s` does not exist. ' +
  'Event streams need a long-lived HTTP/2 connection and an SDK that decodes the binary frames, so use the Python (boto3) tab. ' +
  'To see the same request without streaming, open the matching non-streaming operation and use its CLI tab.';

/* -------------------------------------------------------------------------- */
/* Operations                                                                  */
/* -------------------------------------------------------------------------- */

const invokeModel = {
  id: 'InvokeModel',
  tab: 'invoke',
  variant: { api: 'invoke', delivery: 'complete' },
  title: 'InvokeModel',
  api: 'InvokeModel',
  summary: 'Send a model-specific JSON body to any Bedrock model and get its complete response back in one call.',
  streaming: false,
  iam: 'bedrock:InvokeModel',
  docs: `${DOCS}/API_runtime_InvokeModel.html`,
  cliDocs: `${CLI_DOCS}/invoke-model.html`,
  concepts: [
    'The `body` is whatever JSON that specific model expects, so Claude, Nova, Llama and Titan all differ. The studio builds the right shape from the model ID.',
    'Both `contentType` and `accept` are usually `application/json`.',
    'The reply `body` is a stream of bytes: read it, then `json.loads` it. The CLI instead writes it to an output file.',
    'Token counts come back as HTTP headers (`x-amzn-bedrock-input-token-count`, `...-output-token-count`).',
    'Stop sequences are named differently per model: Claude `stop_sequences`, Nova and Titan `stopSequences` (inside their config object), Mistral `stop`. Llama has none in InvokeModel. Converse hides all of this behind one `inferenceConfig.stopSequences`.',
    'Use InvokeModel for model-specific features, embeddings, and image or video models. For plain chat, Converse is simpler.',
  ],
  tryThis: [
    'Switch the model between Nova and Claude and compare the request body in the code.',
    'Set Max tokens to 10 to see the response get cut off.',
    'Run the same call from the CLI tab and compare the response.json file with the Python output.',
  ],
  fields: (ctx) => commonFields(ctx),
  python(ctx, p) {
    const family = modelFamily(p.modelId);
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock-runtime' } })}
${pyVars(ctx, p)}

# InvokeModel needs the request body in this model's own format (${FAMILY_LABEL[family]}).
${pyBody(family, p)}

response = bedrock.invoke_model(
    modelId=MODEL_ID,
    body=json.dumps(body),
    contentType="application/json",
    accept="application/json",
)

# The response body is a stream of bytes: read it, then parse the JSON.
model_response = json.loads(response["body"].read())

print(json.dumps({
    "contentType": response["contentType"],
    "response": model_response,
    # Token usage is reported in HTTP headers:
    "ResponseMetadata": {"HTTPHeaders": response["ResponseMetadata"]["HTTPHeaders"]},
}, indent=2))
`;
  },
  cli(ctx, p) {
    const family = modelFamily(p.modelId);
    return cliLines([
      'aws bedrock-runtime invoke-model',
      `--model-id ${shArg(p.modelId)}`,
      '--content-type application/json',
      '--accept application/json',
      '--cli-binary-format raw-in-base64-out',
      `--body ${shJson(bodyObject(family, p))}`,
      ...cliCommon(ctx),
      'response.json   # the model response is written to this file',
    ]);
  },
};

const invokeModelStream = {
  id: 'InvokeModelWithResponseStream',
  tab: 'invoke',
  variant: { api: 'invoke', delivery: 'stream' },
  title: 'InvokeModelWithResponseStream',
  api: 'InvokeModelWithResponseStream',
  summary: 'Same as InvokeModel, but the answer arrives in chunks while the model is still generating.',
  streaming: true,
  iam: 'bedrock:InvokeModelWithResponseStream',
  docs: `${DOCS}/API_runtime_InvokeModelWithResponseStream.html`,
  concepts: [
    'The response `body` is an event stream; each event holds `chunk.bytes`, a JSON fragment in the same model-specific format as InvokeModel.',
    'You must pull the new text out of each chunk yourself, and the path differs per model family (see `extract_text`).',
    'The final chunk carries `amazon-bedrock-invocationMetrics` with token counts and latency, including time to first byte.',
    'Streaming lowers perceived latency for chat UIs: the first words show up almost immediately.',
  ],
  tryThis: [
    'Tick "Show raw stream events" to see each chunk the model sends.',
    'Compare `firstByteLatency` with `invocationLatency` in the metrics at the end.',
    'Raise Max tokens to 2000 and ask for a long essay to watch the text arrive progressively.',
  ],
  fields: (ctx) => commonFields(ctx, { extra: [showEventsField] }),
  python(ctx, p) {
    const family = modelFamily(p.modelId);
    const loopBody = p.showEvents
      ? `    print(json.dumps(chunk), flush=True)  # one raw event per line`
      : `    print(extract_text(chunk), end="", flush=True)  # print text as it arrives`;
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock-runtime' } })}
${pyVars(ctx, p)}

# Request body: identical to InvokeModel (${FAMILY_LABEL[family]}).
${pyBody(family, p)}


${pyExtractText(family)}


response = bedrock.invoke_model_with_response_stream(
    modelId=MODEL_ID,
    body=json.dumps(body),
    contentType="application/json",
    accept="application/json",
)

metrics = None
for event in response["body"]:                  # an event stream, not a single payload
    chunk = json.loads(event["chunk"]["bytes"])  # each event is a JSON fragment
    if "amazon-bedrock-invocationMetrics" in chunk:
        metrics = chunk["amazon-bedrock-invocationMetrics"]
${loopBody}

print("\\n\\n--- invocation metrics ---")
print(json.dumps(metrics, indent=2))
`;
  },
  cli: null,
  cliNote: NO_CLI_STREAMING.replace('%s', 'invoke-model-with-response-stream'),
};

const converse = {
  id: 'Converse',
  tab: 'invoke',
  variant: { api: 'converse', delivery: 'complete' },
  title: 'Converse',
  api: 'Converse',
  summary: 'One consistent chat API for all text models: same request and response shape no matter which model you pick.',
  streaming: false,
  iam: 'bedrock:InvokeModel (Converse is authorized with this action)',
  docs: `${DOCS}/API_runtime_Converse.html`,
  cliDocs: `${CLI_DOCS}/converse.html`,
  concepts: [
    'Messages are `{role, content: [{text}]}`; roles alternate `user` / `assistant`. The system prompt is a separate `system` list.',
    '`inferenceConfig` (maxTokens, temperature, topP, stopSequences) is the same for every model. `stopSequences` ends the reply as soon as the model writes one of your strings. Whether that string is kept in the text, and the `stopReason` reported (`stop_sequence` or `end_turn`), differs by model.',
    'The reply is `output.message.content[]`; `stopReason` tells you why it ended (end_turn, max_tokens, ...).',
    '`usage` has the token counts and `metrics.latencyMs` the server-side latency, so there is no header digging as with InvokeModel.',
    'Converse also unlocks tool use, guardrails and documents/images with the same code.',
  ],
  tryThis: [
    'Change the model; the code stays identical. That is the point of Converse.',
    'Stop sequences: ask "Count from 1 to 10, write END, then count from 11 to 20", pick the END chip, and the reply stops at 10 instead of going on to 20. Compare `stopReason` across models.',
    'Set Max tokens to 10 and watch `stopReason` become `max_tokens`.',
    'Clear the system prompt: the `system` argument disappears from the request.',
  ],
  fields: (ctx) => commonFields(ctx),
  python(ctx, p) {
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock-runtime' } })}
${pyVars(ctx, p)}

response = bedrock.converse(
    modelId=MODEL_ID,${p.system ? '\n    system=[{"text": system_prompt}],' : ''}
    messages=[
        {"role": "user", "content": [{"text": prompt}]},
    ],
    inferenceConfig=${pyConverseConfig(p)},
)

response.pop("ResponseMetadata", None)  # trimmed: HTTP details are noise here
print(json.dumps(response, indent=2, default=str))
`;
  },
  cli(ctx, p) {
    return cliLines([
      'aws bedrock-runtime converse',
      `--model-id ${shArg(p.modelId)}`,
      ...(p.system ? [`--system ${shJson([{ text: p.system }])}`] : []),
      `--messages ${shJson([{ role: 'user', content: [{ text: p.prompt }] }])}`,
      `--inference-config ${shJson(converseConfig(p))}`,
      ...cliCommon(ctx),
    ]);
  },
};

const converseStream = {
  id: 'ConverseStream',
  tab: 'invoke',
  variant: { api: 'converse', delivery: 'stream' },
  title: 'ConverseStream',
  api: 'ConverseStream',
  summary: 'Converse, but streamed: the same unified request, with the reply delivered as a sequence of typed events.',
  streaming: true,
  iam: 'bedrock:InvokeModelWithResponseStream (ConverseStream is authorized with this action)',
  docs: `${DOCS}/API_runtime_ConverseStream.html`,
  concepts: [
    'The request is exactly the Converse request; only the call (and reading the reply) changes.',
    'Events arrive in order: `messageStart` → `contentBlockStart` → many `contentBlockDelta` → `contentBlockStop` → `messageStop` → `metadata`.',
    'Text lives in `contentBlockDelta.delta.text`. Nothing needs model-specific parsing, unlike InvokeModelWithResponseStream.',
    'The final `metadata` event has `usage` and `metrics`, and `messageStop` has the `stopReason`.',
  ],
  tryThis: [
    'Tick "Show raw stream events" to see the full event sequence.',
    'Count the `contentBlockDelta` events: each is a small piece of text.',
    'Compare with InvokeModelWithResponseStream: the same task needs a lot less parsing here.',
  ],
  fields: (ctx) => commonFields(ctx, { extra: [showEventsField] }),
  python(ctx, p) {
    const loop = p.showEvents
      ? `for event in response["stream"]:
    kind = next(iter(event))                    # e.g. contentBlockDelta, messageStop, metadata
    print(f"{kind}: {json.dumps(event[kind], default=str)}", flush=True)
    if kind == "messageStop":
        stop_reason = event[kind]["stopReason"]
    elif kind == "metadata":
        metadata = event[kind]`
      : `for event in response["stream"]:
    if "contentBlockDelta" in event:            # a new piece of text
        print(event["contentBlockDelta"]["delta"].get("text", ""), end="", flush=True)
    elif "messageStop" in event:                # why the model stopped
        stop_reason = event["messageStop"]["stopReason"]
    elif "metadata" in event:                   # token usage and latency
        metadata = event["metadata"]`;
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock-runtime' } })}
${pyVars(ctx, p)}

response = bedrock.converse_stream(
    modelId=MODEL_ID,${p.system ? '\n    system=[{"text": system_prompt}],' : ''}
    messages=[
        {"role": "user", "content": [{"text": prompt}]},
    ],
    inferenceConfig=${pyConverseConfig(p)},
)

metadata = None
stop_reason = None
${loop}

print("\\n\\n--- stream finished ---")
print(json.dumps({"stopReason": stop_reason, "metadata": metadata}, indent=2, default=str))
`;
  },
  cli: null,
  cliNote: NO_CLI_STREAMING.replace('%s', 'converse-stream'),
};

/* -------------------------------------------------------------------------- */
/* CountTokens: how many input tokens will this request use?                   */
/* -------------------------------------------------------------------------- */

/**
 * CountTokens takes a plain *foundation model* ID (no us./apac./global. prefix) and only some models
 * support it (Claude models, not Nova), so it gets its own model field with matching suggestions.
 */
const COUNT_MODELS = [
  { label: 'Claude Haiku 4.5', id: 'anthropic.claude-haiku-4-5-20251001-v1:0' },
  { label: 'Claude Sonnet 4.5', id: 'anthropic.claude-sonnet-4-5-20250929-v1:0' },
];
const tokenModelField = {
  name: 'tokenModelId',
  label: 'Model ID',
  type: 'model',
  supports: 'count-tokens', // the picker checks which of the account's models actually support this call
  presets: COUNT_MODELS, // shown until that check finishes
  default: COUNT_MODELS[0].id,
  help: 'A plain foundation model ID (no us. / apac. / global. prefix). Only a few models support CountTokens: the picker checks which ones your account can use.',
};
/** Model + the same system / prompt inputs as the invoke calls; generation settings don't apply. */
const tokenFields = (ctx) => [tokenModelField, ...commonFields(ctx).filter((f) => ['system', 'prompt'].includes(f.name))];
/** The count calls reuse the invoke code builders, which read `modelId`. */
const asCountParams = (p) => ({ ...p, modelId: p.tokenModelId });

const COUNT_CONCEPTS = [
  'CountTokens returns `inputTokens`: how many tokens this exact request would consume. Nothing is generated.',
  'Every model tokenizes differently, so the same text gives different counts on different models.',
  'The `input` is a tagged union: `converse` (messages + system) or `invokeModel` (the model\'s own request body). It must be a valid request for that model.',
  'Use it to estimate cost (tokens × price), check a prompt fits the context window, and choose `max_tokens`.',
  'It takes a plain **foundation model ID** (`anthropic.claude-haiku-4-5-20251001-v1:0`), not an inference profile ID (`apac.…`, `global.…`).',
  'Not every model supports CountTokens (for example Amazon Nova does not). If you see "doesn\'t support counting tokens", pick a Claude model.',
];
const COUNT_TRY = [
  'Count the same prompt with two different Claude models and compare.',
  'Put a Nova model ID in the field to see the "doesn\'t support counting tokens" error.',
  'Paste a long document into the prompt and watch the count grow.',
  'Run Converse with the same input: its `usage.inputTokens` should match (or be very close).',
];
const COUNT_BASE = {
  tab: 'tokens',
  title: 'CountTokens',
  api: 'CountTokens',
  streaming: false,
  iam: 'bedrock:CountTokens',
  docs: `${DOCS}/API_runtime_CountTokens.html`,
  cliDocs: `${CLI_DOCS}/count-tokens.html`,
  concepts: COUNT_CONCEPTS,
  tryThis: COUNT_TRY,
  fields: tokenFields,
};

const countTokensConverse = {
  ...COUNT_BASE,
  id: 'CountTokensConverse',
  variant: { api: 'converse' },
  label: 'CountTokens · Converse input',
  summary: 'Count the input tokens of a Converse-style request (system prompt + messages) before you send it.',
  python(ctx, raw) {
    const p = asCountParams(raw);
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock-runtime' } })}
${pyVars(ctx, p, { generation: false })}

response = bedrock.count_tokens(
    modelId=MODEL_ID,
    input={
        "converse": {${p.system ? '\n            "system": [{"text": system_prompt}],' : ''}
            "messages": [
                {"role": "user", "content": [{"text": prompt}]},
            ],
        }
    },
)

response.pop("ResponseMetadata", None)
print(json.dumps(response, indent=2))
`;
  },
  cli(ctx, raw) {
    const p = asCountParams(raw);
    const input = {
      converse: {
        ...(p.system ? { system: [{ text: p.system }] } : {}),
        messages: [{ role: 'user', content: [{ text: p.prompt }] }],
      },
    };
    return cliLines([
      'aws bedrock-runtime count-tokens',
      `--model-id ${shArg(p.modelId)}`,
      `--input ${shJson(input)}`,
      ...cliCommon(ctx),
    ]);
  },
};

const countTokensInvoke = {
  ...COUNT_BASE,
  id: 'CountTokensInvoke',
  variant: { api: 'invoke' },
  label: 'CountTokens · InvokeModel input',
  summary: "Count the input tokens of a raw InvokeModel request body, in the model's own format.",
  python(ctx, raw) {
    const p = asCountParams(raw);
    const family = modelFamily(p.modelId);
    const gen = { ...p, maxTokens: 512, temperature: 0.5 }; // the body must be a complete, valid request
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock-runtime' } })}
${pyVars(ctx, gen)}

# The same body you would send to InvokeModel (${FAMILY_LABEL[family]}).
${pyBody(family, gen)}

response = bedrock.count_tokens(
    modelId=MODEL_ID,
    input={"invokeModel": {"body": json.dumps(body).encode("utf-8")}},
)

response.pop("ResponseMetadata", None)
print(json.dumps(response, indent=2))
`;
  },
  cli(ctx, raw) {
    const p = asCountParams(raw);
    const family = modelFamily(p.modelId);
    const body = bodyObject(family, { ...p, maxTokens: 512, temperature: 0.5 });
    // Inside a JSON argument a blob must be base64: this is the InvokeModel body, encoded.
    const input = { invokeModel: { body: Buffer.from(JSON.stringify(body), 'utf8').toString('base64') } };
    return cliLines([
      'aws bedrock-runtime count-tokens',
      `--model-id ${shArg(p.modelId)}`,
      `--input ${shJson(input)}`,
      ...cliCommon(ctx),
    ]);
  },
};

/* -------------------------------------------------------------------------- */

export const modelPresets = (ctx) => {
  const p = inferenceProfilePrefix(ctx.region);
  return [
    { label: 'Amazon Nova Micro', id: `${p}amazon.nova-micro-v1:0` },
    { label: 'Amazon Nova Lite', id: `${p}amazon.nova-lite-v1:0` },
    { label: 'Amazon Nova Pro', id: `${p}amazon.nova-pro-v1:0` },
    { label: 'Claude Haiku 4.5', id: `${p}anthropic.claude-haiku-4-5-20251001-v1:0` },
    { label: 'Claude Sonnet 4.5', id: `${p}anthropic.claude-sonnet-4-5-20250929-v1:0` },
    { label: 'Llama 3.3 70B Instruct', id: `${p}meta.llama3-3-70b-instruct-v1:0` },
  ];
};

/** Used by the Model ID picker to list what the account can use. */
export const listModelsCli = [
  ['bedrock', 'list-foundation-models', '--by-output-modality', 'TEXT', '--output', 'json'],
  ['bedrock', 'list-inference-profiles', '--max-results', '1000', '--output', 'json'],
];

export const runtimeOperations = [converse, converseStream, invokeModel, invokeModelStream, countTokensConverse, countTokensInvoke];
