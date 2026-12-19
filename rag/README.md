# PDF RAG (Strands + S3 Vectors + AgentCore Runtime)

```
ingest:  PDF in S3 -> Lambda (ingestion/embed) -> Titan v2 embeddings -> S3 Vectors
ask:     question -> AgentCore Runtime (app/agent) -> Strands agent -> search_document -> S3 Vectors
```

| Variable | Lambda | Agent |
| --- | --- | --- |
| `AWS_REGION` | set by Lambda (reserved, do not add it) | set by AgentCore |
| `VECTOR_BUCKET` | add in the console | `agentcore/agentcore.json` |
| `VECTOR_INDEX` | add in the console | `agentcore/agentcore.json` |
| `BEDROCK_MODEL_ID` | - | `agentcore/agentcore.json`, default `apac.amazon.nova-micro-v1:0` |

Both sides must use the same bucket and index. The two `iam-policy.json` files name the buckets
(`kb-bedrock-nalan`, `agentcore-vector`): edit them if yours differ.

## 1. Ingest: Lambda in the console

1. `python ingestion/embed/build.py` creates `ingestion/embed/dist/embed.zip`.
2. Create a function: Python 3.13, handler `lambda_function.lambda_handler` (the default). Upload the zip.
3. Configuration: memory **1024 MB**, timeout **5 min** (the 3 s default is too short).
4. Environment variables: `VECTOR_BUCKET=agentcore-vector`, `VECTOR_INDEX=rag-index`.
5. Execution role: add `ingestion/embed/iam-policy.json` as an inline policy.
6. Run it with a test event:

   ```json
   {"bucket": "kb-bedrock-nalan", "key": "aws-docs/generative-ai-lens.pdf"}
   ```

   Or add an S3 trigger for object-created events with suffix `.pdf`.

The vector bucket must exist. **Let the Lambda create the index**: the chunk text has to be
non-filterable metadata, which can only be set at creation.

### Parsing and chunking

The zip includes `pypdf`, which extracts text from each PDF page; it does not perform OCR.
Set Lambda environment variable `CHUNK_STRATEGY` to one of:

- `fixed` (default): page-local windows of up to 2,000 characters with 200 characters overlap.
- `hierarchical`: embed 500-character children and return their 2,000-character parent as context.
- `semantic`: group neighboring sentences by cosine similarity of their Titan embeddings. Set
  `SEMANTIC_SIMILARITY` (default `0.7`) to adjust the boundary threshold. This makes extra
  Bedrock calls and can take longer and cost more. Sentence splitting is heuristic.

All strategies keep chunks within a page for citations. Use a separate `VECTOR_INDEX` for
each experiment and set the agent's `VECTOR_INDEX` to match. Rebuild and upload the Lambda zip
after changing code. Existing vectors are **not deleted**: matching keys are overwritten and
extra old keys remain. Switching strategies in the same index therefore mixes results. To start
fresh, use a new index or explicitly delete the old index yourself; deleting an index removes
all documents in it.

## 2. Agent: AgentCore

Needs Node.js 20.12+ and a recent [uv](https://docs.astral.sh/uv/) (0.5.5 is too old, 0.14.0 works).

```
npm install -g @aws/agentcore
cd rag
agentcore dev        # run locally
agentcore deploy     # bootstraps CDK on first use, then creates the IAM role and runtime
agentcore invoke --runtime agent --payload '{"prompt": "How do I protect against prompt injection?"}'
```

Callers need AWS credentials (`AWS_IAM` authorizer). The response is `{"answer": "..."}`.

## Limits

- Text PDFs only: a scanned PDF fails with "No text in ...".
- Re-ingesting the same key overwrites its chunks. If the new PDF is shorter, old chunks remain: delete the index first.
- Each question stands alone, with no chat history.
- Page citations are PDF page positions, which can differ from printed page numbers.
