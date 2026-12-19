import { cliCommon, cliLines, pySession, shArg } from '../helpers.js';

/**
 * "List" tab: discovery calls. They live on other Bedrock endpoints than bedrock-runtime:
 *   bedrock        control plane (models, inference profiles, ...)
 *   bedrock-agent  agents and knowledge bases (build time)
 */

const API_DOCS = 'https://docs.aws.amazon.com/bedrock/latest/APIReference';
const CLI_DOCS = 'https://docs.aws.amazon.com/cli/latest/reference';

const maxItemsField = {
  name: 'maxItems',
  label: 'Max items',
  type: 'number',
  min: 1,
  max: 1000,
  step: 1,
  default: 50,
  help: 'Stop after this many results. Paginated list calls return one page at a time, so the code follows the page tokens for you.',
};

const anyOr = (values) => [{ value: '', label: 'Any' }, ...values.map((v) => ({ value: v, label: v }))];

const PAGINATION_CONCEPT =
  'List calls are paginated: each response holds one page plus a `nextToken` for the next. A boto3 **paginator** (and the CLI\'s `--max-items`) follows the tokens for you.';

/** Python call arguments, one per line, only for values the user actually set. */
function pyKwargs(pairs, indent = '    ') {
  const set = pairs.filter(([, v]) => v !== '' && v != null);
  return set.map(([k, v]) => `${indent}${k}=${JSON.stringify(v)},`);
}

const listKnowledgeBases = {
  id: 'ListKnowledgeBases',
  tab: 'list',
  variant: { what: 'kb' },
  title: 'ListKnowledgeBases',
  api: 'ListKnowledgeBases',
  summary: 'List the Bedrock knowledge bases (managed RAG data sources) in this region.',
  streaming: false,
  iam: 'bedrock:ListKnowledgeBases',
  docs: `${API_DOCS}/API_agent_ListKnowledgeBases.html`,
  cliDocs: `${CLI_DOCS}/bedrock-agent/list-knowledge-bases.html`,
  concepts: [
    'Knowledge bases are managed through the **bedrock-agent** API (the build-time side of Bedrock Agents), not `bedrock-runtime`. Querying one later uses `bedrock-agent-runtime` (`Retrieve`, `RetrieveAndGenerate`).',
    'Each summary has the `knowledgeBaseId` you pass to those runtime calls, plus `name`, `status` and `updatedAt`.',
    PAGINATION_CONCEPT,
    'Knowledge bases are regional: the list only shows the ones in the region from your `.env`.',
  ],
  tryThis: [
    'Change `AWS_REGION` in `.env`: the list changes, because knowledge bases belong to one region.',
    'Set Max items to 1 and compare the CLI output: it includes a `NextToken` when more results exist.',
    'Copy a `knowledgeBaseId`: you will need it for `Retrieve` calls later.',
  ],
  fields: () => [maxItemsField],
  python(ctx, p) {
    return `${pySession(ctx, { client: { var: 'agent', service: 'bedrock-agent' } })}
# Knowledge bases are managed by the "bedrock-agent" API, not "bedrock-runtime".
max_items = ${p.maxItems}

# Each call returns one page; the paginator keeps following nextToken for you.
paginator = agent.get_paginator("list_knowledge_bases")
summaries = []
for page in paginator.paginate(PaginationConfig={"MaxItems": max_items}):
    summaries.extend(page["knowledgeBaseSummaries"])

print(json.dumps({"knowledgeBaseSummaries": summaries}, indent=2, default=str))
`;
  },
  cli(ctx, p) {
    return cliLines(['aws bedrock-agent list-knowledge-bases', `--max-items ${p.maxItems}`, ...cliCommon(ctx)]);
  },
};

const listFoundationModels = {
  id: 'ListFoundationModels',
  tab: 'list',
  variant: { what: 'models' },
  title: 'ListFoundationModels',
  api: 'ListFoundationModels',
  summary: 'List the foundation models Bedrock offers in this region, optionally filtered.',
  streaming: false,
  iam: 'bedrock:ListFoundationModels',
  docs: `${API_DOCS}/API_ListFoundationModels.html`,
  cliDocs: `${CLI_DOCS}/bedrock/list-foundation-models.html`,
  concepts: [
    'This is a **control-plane** call on the `bedrock` endpoint (not `bedrock-runtime`): it describes models, it does not run them.',
    'Each summary has the `modelId` to use in Converse / InvokeModel, its input and output modalities, and the inference types it supports (`ON_DEMAND`, `PROVISIONED`, `INFERENCE_PROFILE`).',
    'A model that only supports `INFERENCE_PROFILE` cannot be called with its plain ID: use a cross-region inference profile ID (see List → Inference profiles).',
    'Listing a model does not mean you can call it: access and IAM permissions are separate.',
  ],
  tryThis: [
    'Filter by output modality `TEXT`, then `EMBEDDING`, to see which models fit your use case.',
    'Filter by provider `anthropic` and compare the inference types across models.',
    'Look for models whose inference types do not include `ON_DEMAND`.',
  ],
  fields: () => [
    { name: 'byOutputModality', label: 'Output modality', type: 'select', options: anyOr(['TEXT', 'IMAGE', 'EMBEDDING']), default: 'TEXT' },
    { name: 'byProvider', label: 'Provider', type: 'text', default: '', help: 'For example: anthropic, amazon, meta. Leave empty for all.' },
    { name: 'byInferenceType', label: 'Inference type', type: 'select', options: anyOr(['ON_DEMAND', 'PROVISIONED']), default: '' },
  ],
  python(ctx, p) {
    const kwargs = pyKwargs([
      ['byOutputModality', p.byOutputModality],
      ['byProvider', p.byProvider.trim()],
      ['byInferenceType', p.byInferenceType],
    ]);
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock' } })}
# "bedrock" is the control-plane client (models, profiles, ...); "bedrock-runtime" runs models.
response = bedrock.list_foundation_models(${kwargs.length ? `\n${kwargs.join('\n')}\n` : ''})

print(json.dumps({"modelSummaries": response["modelSummaries"]}, indent=2, default=str))
`;
  },
  cli(ctx, p) {
    return cliLines([
      'aws bedrock list-foundation-models',
      ...(p.byOutputModality ? [`--by-output-modality ${shArg(p.byOutputModality)}`] : []),
      ...(p.byProvider.trim() ? [`--by-provider ${shArg(p.byProvider.trim())}`] : []),
      ...(p.byInferenceType ? [`--by-inference-type ${shArg(p.byInferenceType)}`] : []),
      ...cliCommon(ctx),
    ]);
  },
};

const listInferenceProfiles = {
  id: 'ListInferenceProfiles',
  tab: 'list',
  variant: { what: 'profiles' },
  title: 'ListInferenceProfiles',
  api: 'ListInferenceProfiles',
  summary: 'List the inference profiles (cross-region routing IDs such as us. / eu. / apac. / global.) available to call models.',
  streaming: false,
  iam: 'bedrock:ListInferenceProfiles',
  docs: `${API_DOCS}/API_ListInferenceProfiles.html`,
  cliDocs: `${CLI_DOCS}/bedrock/list-inference-profiles.html`,
  concepts: [
    'An **inference profile** routes a request across several regions so you get more throughput. You call it with its `inferenceProfileId`, for example `apac.amazon.nova-lite-v1:0`, as the `modelId`.',
    '`SYSTEM_DEFINED` profiles are created by AWS; `APPLICATION` profiles are ones you create (for example to track cost per app).',
    'Many newer models can only be called through a profile, which is why a plain model ID sometimes fails with "on-demand throughput isn\'t supported".',
    PAGINATION_CONCEPT,
  ],
  tryThis: [
    'Copy an `inferenceProfileId` and use it as the Model ID on the Invoke tab.',
    'Compare the `models` list of a `global.` profile and a regional one: the regions it can route to differ.',
    'Filter to `APPLICATION` to see profiles created in your account (often none).',
  ],
  fields: () => [
    { name: 'typeEquals', label: 'Profile type', type: 'select', options: anyOr(['SYSTEM_DEFINED', 'APPLICATION']), default: '' },
    maxItemsField,
  ],
  python(ctx, p) {
    const kwargs = pyKwargs([['typeEquals', p.typeEquals]], '        ');
    return `${pySession(ctx, { client: { var: 'bedrock', service: 'bedrock' } })}
max_items = ${p.maxItems}

paginator = bedrock.get_paginator("list_inference_profiles")
summaries = []
for page in paginator.paginate(${kwargs.length ? `\n${kwargs.join('\n')}\n        ` : ''}PaginationConfig={"MaxItems": max_items}):
    summaries.extend(page["inferenceProfileSummaries"])

print(json.dumps({"inferenceProfileSummaries": summaries}, indent=2, default=str))
`;
  },
  cli(ctx, p) {
    return cliLines([
      'aws bedrock list-inference-profiles',
      ...(p.typeEquals ? [`--type-equals ${shArg(p.typeEquals)}`] : []),
      `--max-items ${p.maxItems}`,
      ...cliCommon(ctx),
    ]);
  },
};

export const listOperations = [listKnowledgeBases, listFoundationModels, listInferenceProfiles];
