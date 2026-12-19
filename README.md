<img src="public/icon-512.png" alt="AWS Learning Studio icon: a cloud with a play button" width="96" align="right" />

# AWS Learning Studio

A local studio for learning AWS services by running real calls. Pick an operation, tweak the parameters, and the studio generates **Python (boto3)** and **AWS CLI** code you can edit and run. It runs them with your own AWS CLI credentials and shows the results in the browser.

Starting with **Amazon Bedrock**, on one page with three tabs:

| Tab | Calls |
| --- | --- |
| **Invoke** | `Converse`, `ConverseStream`, `InvokeModel`, `InvokeModelWithResponseStream` |
| **Count tokens** | `CountTokens` (with a Converse or InvokeModel style input) |
| **List** | `ListKnowledgeBases`, `ListFoundationModels`, `ListInferenceProfiles` |

Plus four small pages that show a service's capabilities and the API code. Each has one switch to pick the call, and **sample files** (`samples/`, with sources and licences) so every call works on first run:

| Page | Calls |
| --- | --- |
| **Comprehend** | `DetectPiiEntities` (with the text redacted for you), `DetectEntities`. Detected spans are highlighted in your text. |
| **Rekognition** | `DetectLabels`, `DetectText`, `DetectFaces`, `DetectModerationLabels`. Sample chips for a dog photo, a street sign and a group portrait; or your own JPEG/PNG path (sent as bytes) or `s3://bucket/key`. |
| **Textract** | `DetectDocumentText`, `AnalyzeDocument` (form key/values and table cells, as tables), `AnalyzeExpense` (invoice/receipt fields). Sample invoice included. |
| **Transcribe** | *Upload sample* (step 1: copies a bundled audio file into a bucket you name), `StartTranscriptionJob`, `GetTranscriptionJob` (prints the transcript when done), `ListTranscriptionJobs`. |

**Previews.** Under a file field, the chosen image shows as a thumbnail and an audio file gets a play control, so you can see or hear what you are about to send. It works for the sample chips and for any local path you type (images and audio only, `s3://` objects have no preview). The page fetches the file through `/api/preview`, which needs the page's session token and serves only image and audio files by absolute path.

**Cost hints.** Every call shows a small green chip (`≈ ₹0.115 per image`) with the Asia Pacific (Mumbai, `ap-south-1`) list price; hover it for the detail. The **Prices in** control at the top right switches between **INR** (the default) and **USD**, and in INR mode you can edit the exchange rate (**US$1 = ₹ 92** by default). Both choices are remembered in the browser. AWS publishes these prices in USD, so INR is a plain conversion at your rate. Prices come from the public AWS Price List (checked December 2026) and exclude free tier, taxes (GST) and discounts, so treat them as a guide and confirm on the service's pricing page. Bedrock text calls are billed per token and vary by model; the hint uses Amazon Nova Lite as the example. List and CountTokens calls are free.

More services plug in later (see [Adding a service](#adding-a-service)).

**Visual Guides** provides interactive AIP-C01 comparisons inside the studio, including chunking strategies, inference parameters, Converse vs InvokeModel, IAM and SCPs, and Bedrock Guardrails. The [standalone guides](visual-guides/README.md) also work directly in a browser.

```
npm install
npm run dev
```

Then open <http://localhost:3000>.

No Docker, database, Redis or cloud infrastructure: it is one local Node process.

## Setup

**Requirements:** Node.js 20.12+, [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) with a working profile (`aws configure`, `aws configure sso`, ...), and [uv](https://docs.astral.sh/uv/) for the boto3 examples (it provisions Python and the virtualenv).

1. `cp .env.example .env` (Windows: `copy .env.example .env`) and set your profile and region:

   ```ini
   AWS_PROFILE=default
   AWS_REGION=us-east-1
   BEDROCK_MODEL_ID=us.amazon.nova-lite-v1:0
   ```

2. `npm install`. A `postinstall` step runs `uv sync`, which creates a private `.venv` with the dependencies in `pyproject.toml` (boto3); your global Python is untouched. To add Python packages for your own experiments, use `uv add <package>`. Skip it with `SKIP_PYTHON_SETUP=1`, or rerun it with `npm run setup:python`.
3. `npm run dev`

   `npm run dev` has **live reload**: edit anything in `public/`, `.env` or `server/` and the open browser tab refreshes itself (the server restarts on `server/` changes). Your parameters, code and last output are kept across the reload. `npm start` runs the same server without watching.

The header shows what the studio sees: profile, region, your AWS account/identity, CLI version, Python and boto3. A banner explains anything that needs fixing (for example `aws sso login --profile <name>` when an SSO session expired).

### `.env` reference

| Variable | Default | Meaning |
| --- | --- | --- |
| `AWS_PROFILE` | default credential chain | Profile from `aws configure list-profiles` |
| `AWS_REGION` | the profile's region, else `us-east-1` | Region used by every call |
| `BEDROCK_MODEL_ID` | Nova Lite with a region-matched prefix | Default model in the examples |
| `PORT` | `3000` | UI port (restart to change) |
| `PYTHON_BIN` | `.venv`, then `python` / `py` / `python3` | Python used to run boto3 code. A path or a command such as `py -3` |
| `RUN_TIMEOUT_SECONDS` | `120` | A run is killed after this long |

`.env` is re-read on every request, so changing the profile or region does not need a restart. `.env` wins over variables already set in your shell.

> Models: recent models are called through a **cross-region inference profile** (IDs starting `us.`, `eu.`, `apac.` or `global.`). If a call says the model "isn't supported" or the ID is invalid, open the **Model ID** picker: it lists what your account can use in the current region.

## Using the studio

One page per service (`#/bedrock`), with **tabs** for groups of calls and **switches** inside a tab for the exact call. For Bedrock:

- **Tabs:** *Invoke*, *Count tokens*, *List*. Each tab remembers the call you last used on it.
- **Invoke tab, two switches:** **API** (`Converse` or `InvokeModel`) × **Response** (`Complete` or `Streaming`). The four combinations are the four operations, and the selected one is named under the switches (`#/bedrock-runtime/ConverseStream` deep-links to it).
- **Model picker:** click the Model ID field (or ▾) to browse, or type to search. Words match anywhere in the ID or name (`haiku 4.5`, `claude global`, `nova pro`), results are ranked and highlighted, and typos fall back to close matches. Your account's models load on first open (cached for a day; **Reload from account** refreshes). Recent picks are listed first, and any custom ID can be typed.
- **Parameters are shared** across the four calls: prompts on the left, model and settings on the right. Switching calls keeps what you typed.
- **Stop sequences** (comma-separated, with an `END` quick-pick chip): generation ends as soon as the model writes one. Converse sends `inferenceConfig.stopSequences`; InvokeModel uses each model's own key (Claude `stop_sequences`, Nova and Titan `stopSequences`, Mistral `stop`; Llama has none). Try the prompt "Count from 1 to 10, write END, then count from 11 to 20" with `END`. Whether the matched text stays in the reply, and the `stopReason`, varies by model (on Nova the reply keeps `END` and says `end_turn`).
- **Run** (`Ctrl/Cmd+Enter`) with **Python** or **AWS CLI** (the CLI is disabled for the two streaming calls). The **Output** is the focus: live console, the model reply with token and latency stats, files the CLI wrote (such as `response.json`), and plain-English hints for common errors.
- **Code is hidden until you want it.** **</> Show code** opens the generated, editable code beside the output (below it on narrow screens). Run uses your edits if you made any; changing a parameter regenerates the code.
- **Nothing is lost when you navigate.** The page keeps its parameters, edited code and last output across tabs, other pages and reloads (browser localStorage), even while a run is in progress. **Reset** restores defaults and clears the output.
- **Count tokens** takes a plain foundation model ID (`anthropic.claude-haiku-4-5-20251001-v1:0`), not an inference profile ID, and only some models support it (Claude yes, Nova no). It has its own Model ID field for that reason: on first open the picker **checks which of your Anthropic models actually support it** (it tries each once with a tiny count request, a few seconds, cached for a day; *Check again* redoes it) and lists only those. In a test account that was 5 of 15 models (Claude 4.5/4.6 Haiku, Sonnet and Opus); newer Claude models and Nova were rejected. The result is shown as a big number.
- **List results** appear as a table (with the full JSON in the console). Knowledge bases come from the `bedrock-agent` API; models and inference profiles from the `bedrock` control plane. Pagination is done with a boto3 paginator / the CLI's `--max-items`.
- *About this call* (collapsed) explains how the selected call works, what to try, and the IAM action it needs.

**AWS CLI commands** are executed directly, not through a shell, so the bash-style quoting (`'...'`, `\` line breaks) behaves the same on Windows, macOS and Linux. Only commands starting with `aws` run.

**The two streaming operations have no CLI tab.** `aws bedrock-runtime converse-stream` and `invoke-model-with-response-stream` do not exist; the CLI cannot consume event streams. Use Python for those.

### IAM permissions

The [Bedrock IAM policy](public/bedrock-iam-policy.json) covers the Bedrock page's invocation, streaming, token counting, list calls, and model picker. Open **IAM policy (JSON)** on the Bedrock page or use the file when adding an identity-based policy to your AWS CLI user's or role's permissions. The policy allows foundation models and inference profiles across commercial AWS regions, including cross-region inference destinations. To limit access, replace the wildcard model and profile ARNs with the specific resources you want to allow.

`Converse` and `InvokeModel` need `bedrock:InvokeModel`. `ConverseStream` and `InvokeModelWithResponseStream` need `bedrock:InvokeModelWithResponseStream`. `CountTokens` needs `bedrock:CountTokens`, and the List tab needs `bedrock:ListKnowledgeBases`, `bedrock:ListFoundationModels` and `bedrock:ListInferenceProfiles`. The Model ID picker additionally uses `bedrock:ListFoundationModels` and `bedrock:ListInferenceProfiles`.

The other pages need the action named after the call (`comprehend:DetectPiiEntities`, `rekognition:DetectLabels`, `transcribe:StartTranscriptionJob`, ...); each call's *About* section names it. Transcribe and Rekognition-from-S3 also need `s3:GetObject` on your file.

**Transcribe needs your media in S3 (same region).** The *Upload sample* step runs `s3.upload_file` / `aws s3 cp` into a bucket **you name** (`s3:PutObject`), under `learning-studio/`. The studio never creates buckets or other resources for you, so make a bucket first if you have none (`aws s3 mb s3://your-unique-name --region <region>`), and delete the uploaded file and bucket afterwards if you want nothing left behind. Starting a transcription job creates a job record in your account. Job names must be unique, so change the name to run again. Live (streaming) transcription is not included.

**Textract with the AWS CLI:** `--document` cannot take a local file directly, so the CLI works with an S3 object, or with a JSON file holding the base64 bytes (the bundled invoice ships one). Python sends any local JPEG/PNG directly.

## Security

The studio can run code, so it is deliberately local only:

- It listens on `127.0.0.1` and rejects requests whose `Host` or `Origin` is not `localhost` / `127.0.0.1` on its port (blocks DNS-rebinding and cross-site requests).
- Running code requires a random per-process token that only the page it serves receives.
- Runs happen in a throwaway temp directory, with a timeout.
- Python code you run has your full user privileges, like any script you run yourself. Don't paste code you don't understand, and don't expose the port to a network.

## Adding a service

Each service is one file in `server/services/` registered in `server/services/index.js`:

```js
export default {
  id: 's3', name: 'Amazon S3', short: 'S3', description: '...', docs: 'https://...',
  // Optional: switches that choose between operations (see server/services/bedrock/index.js: `tabs`, each with `variants`; operations name their `tab` and `variant`). Without it the page shows one switch listing the operations.
  operations: [{
    id: 'ListBuckets', title: 'ListBuckets', api: 'ListBuckets', summary: '...',
    iam: 's3:ListAllMyBuckets', docs: 'https://...',
    concepts: ['...'], tryThis: ['...'],
    fields: (ctx) => [{ name: 'prefix', label: 'Prefix', type: 'text', default: '' }],
    python: (ctx, p) => `import boto3 ...`, // ctx = { profile, region, defaultModel }
    cli: (ctx, p) => `aws s3api list-buckets ...`, // or `cli: null` plus a `cliNote`
  }],
};
```

An operation can set `cost: cost('$0.001 per call', 'tooltip')` (from `helpers.js`) for the price chip. Write prices in USD with a `$`: the UI rewrites every `$amount` into the chosen currency. Field types (add `group: 'prompt'` to put a field in the wide left column): `text` (optional `placeholder` and `samples: [{label, value}]` quick-pick chips, see `sampleChips` in `helpers.js`), `textarea`, `number`, `range`, `checkbox`, `select`, `model`. A response with a `Transcript` or `RedactedText` string is shown as a text card, and an operation with `annotate: true` and a `text` field gets its `BeginOffset`/`EndOffset` results highlighted in that text. The smallest examples are `server/services/comprehend.js` and `transcribe.js`. The UI, sidebar, parameter form, code tabs and output rendering come from that description, so no front-end changes are needed. Helpers for quoting and the boto3 session preamble are in `server/services/helpers.js`.

## Layout

```
server/index.js            Express app: security checks, API, NDJSON run streaming
server/runner.js           Runs python / aws, tool detection, command tokenizer
server/config.js           .env loading
server/services/           One module per AWS service (+ registry and helpers)
public/                    Plain HTML/CSS/ES-module UI, no build step (hash-routed pages)
public/favicon.svg         The app icon (also .ico, apple-touch-icon.png and icon-512.png); a cloud with a play button
scripts/setup-python.mjs   postinstall: `uv sync` -> .venv with boto3
pyproject.toml, uv.lock    Python dependencies (managed by uv)
```
