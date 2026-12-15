import { listOperations } from './list.js';
import { listModelsCli, modelPresets, runtimeOperations } from './runtime.js';
import { cost } from '../helpers.js';

const PER_TOKEN = cost(
  '$0.00004 for a short chat',
  'Billed per token, and the price depends on the model. Example, Amazon Nova Lite in Asia Pacific (Mumbai): $0.000071 per 1K input tokens and $0.000284 per 1K output tokens, so a short chat (100 tokens in, 100 out) is about $0.00004. Claude and larger models cost much more per token: see the Bedrock pricing page.',
);
const FREE = cost('free', 'This call is not billed.');
const COSTS = { CountTokensConverse: FREE, CountTokensInvoke: FREE, ListKnowledgeBases: FREE, ListFoundationModels: FREE, ListInferenceProfiles: FREE };

/**
 * Amazon Bedrock: one service page with tabs. Each operation names its tab (op.tab) and which
 * combination of that tab's switches it is (op.variant).
 */
export default {
  id: 'bedrock',
  name: 'Amazon Bedrock',
  short: 'Bedrock',
  description: 'Invoke foundation models, count tokens, and explore what your account can use.',
  docs: 'https://docs.aws.amazon.com/bedrock/latest/userguide/what-is-bedrock.html',
  tabs: [
    {
      id: 'invoke',
      label: 'Invoke',
      variants: [
        {
          id: 'api',
          label: 'API',
          options: [
            { id: 'converse', label: 'Converse', hint: 'One request/response shape for every model' },
            { id: 'invoke', label: 'InvokeModel', hint: "The model's own JSON request body" },
          ],
        },
        {
          id: 'delivery',
          label: 'Response',
          options: [
            { id: 'complete', label: 'Complete', hint: 'One response when the model has finished' },
            { id: 'stream', label: 'Streaming', hint: 'Chunks arrive while the model is generating' },
          ],
        },
      ],
    },
    {
      id: 'tokens',
      label: 'Count tokens',
      variants: [
        {
          id: 'api',
          label: 'Input format',
          options: [
            { id: 'converse', label: 'Converse', hint: 'Messages and a system prompt' },
            { id: 'invoke', label: 'InvokeModel', hint: "The model's own request body" },
          ],
        },
      ],
    },
    {
      id: 'list',
      label: 'List',
      variants: [
        {
          id: 'what',
          label: 'List',
          options: [
            { id: 'kb', label: 'Knowledge bases' },
            { id: 'models', label: 'Foundation models' },
            { id: 'profiles', label: 'Inference profiles' },
          ],
        },
      ],
    },
  ],
  /**
   * "Which models support X?" probes used by the model picker. CountTokens only works for a few models and no API
   * lists them, so each `provider` model is tried once with a tiny request. Anthropic only: it is the only provider
   * that supports CountTokens today, and it keeps the check to a handful of calls.
   */
  capabilities: {
    'count-tokens': {
      provider: 'anthropic',
      probeArgs: (modelId) => [
        'bedrock-runtime', 'count-tokens', '--model-id', modelId, '--output', 'json',
        '--input', JSON.stringify({ converse: { messages: [{ role: 'user', content: [{ text: 'hi' }] }] } }),
      ],
      unsupportedPattern: /doesn't support counting tokens|model identifier is invalid/i,
    },
  },
  modelPresets,
  listModelsCli,
  operations: [...runtimeOperations, ...listOperations].map((op) => ({ ...op, cost: COSTS[op.id] ?? PER_TOKEN })),
};
