# AWS Learning Studio

A local studio for learning AWS services by running real calls. Pick an operation, tweak the parameters, and the studio generates **Python (boto3)** and **AWS CLI** code you can edit and run. It runs them with your own AWS CLI credentials and shows the results in the browser.

Starting with **Amazon Bedrock Runtime**: `Converse`, `ConverseStream`, `InvokeModel`, `InvokeModelWithResponseStream`. More services plug in later (see [Adding a service](#adding-a-service)).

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

> Models: recent models are called through a **cross-region inference profile** (IDs starting `us.`, `eu.`, `apac.` or `global.`). If a call says the model "isn't supported" or the ID is invalid, use the **Load my models** button next to the model field. It lists what your account can use in the current region.

## Using the studio

- **Parameters** (left) generate the code. Changing one regenerates it.
- **Code** (right) is editable. Switch between **Python (boto3)** and **AWS CLI**. `Ctrl/Cmd+Enter` runs it, **Stop** kills it, **Reset** discards your edits.
- **Output** streams stdout/stderr live, extracts the model reply and token/latency stats when it recognizes the response, shows files the CLI wrote (such as `response.json`), and explains common errors.
- Each operation has a short *How it works* / *Try this* panel plus the IAM action it needs.

**AWS CLI commands** are executed directly, not through a shell, so the bash-style quoting (`'...'`, `\` line breaks) behaves the same on Windows, macOS and Linux. Only commands starting with `aws` run.

**The two streaming operations have no CLI tab.** `aws bedrock-runtime converse-stream` and `invoke-model-with-response-stream` do not exist; the CLI cannot consume event streams. Use Python for those.

### IAM permissions

`Converse` and `InvokeModel` need `bedrock:InvokeModel`. `ConverseStream` and `InvokeModelWithResponseStream` need `bedrock:InvokeModelWithResponseStream`. "Load my models" additionally uses `bedrock:ListFoundationModels` and `bedrock:ListInferenceProfiles`.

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

Field types: `text`, `textarea`, `number`, `range`, `checkbox`, `model`. The UI, sidebar, parameter form, code tabs and output rendering come from that description, so no front-end changes are needed. Helpers for quoting and the boto3 session preamble are in `server/services/helpers.js`.

## Layout

```
server/index.js            Express app: security checks, API, NDJSON run streaming
server/runner.js           Runs python / aws, tool detection, command tokenizer
server/config.js           .env loading
server/services/           One module per AWS service (+ registry and helpers)
public/                    Plain HTML/CSS/ES-module UI, no build step
scripts/setup-python.mjs   postinstall: `uv sync` -> .venv with boto3
pyproject.toml, uv.lock    Python dependencies (managed by uv)
```
