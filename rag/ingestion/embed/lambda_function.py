"""PDF in S3 -> text chunks -> Titan embeddings -> S3 Vectors."""

import hashlib
import io
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import unquote_plus

import boto3
from botocore.config import Config
from pypdf import PdfReader

REGION = os.environ["AWS_REGION"]  # set by Lambda itself
VECTOR_BUCKET = os.environ["VECTOR_BUCKET"]
VECTOR_INDEX = os.environ["VECTOR_INDEX"]

EMBED_MODEL = "amazon.titan-embed-text-v2:0"
DIMENSIONS = 1024
CHUNK_CHARS = 2000
OVERLAP_CHARS = 200
PUT_BATCH = 200  # PutVectors accepts at most 500 per call
CHUNK_STRATEGY = os.environ.get("CHUNK_STRATEGY", "fixed").lower()

config = Config(retries={"total_max_attempts": 8, "mode": "adaptive"})
s3 = boto3.client("s3", region_name=REGION)
bedrock = boto3.client("bedrock-runtime", region_name=REGION, config=config)
vectors = boto3.client("s3vectors", region_name=REGION, config=config)


def embed(text: str) -> list[float]:
    body = {"inputText": text, "dimensions": DIMENSIONS, "normalize": True}
    response = bedrock.invoke_model(modelId=EMBED_MODEL, body=json.dumps(body))
    return json.loads(response["body"].read())["embedding"]


def split(text: str) -> list[str]:
    """Split into overlapping windows, ending each one on whitespace if possible."""
    chunks, start = [], 0
    while start < len(text):
        end = min(start + CHUNK_CHARS, len(text))
        if end < len(text):
            space = max(text.rfind(" ", start, end), text.rfind("\n", start, end))
            if space > start + CHUNK_CHARS // 2:
                end = space
        chunks.append(text[start:end].strip())
        if end == len(text):
            break
        start = end - OVERLAP_CHARS
    return [c for c in chunks if c]


def ensure_index() -> None:
    try:
        vectors.create_index(
            vectorBucketName=VECTOR_BUCKET,
            indexName=VECTOR_INDEX,
            dataType="float32",
            dimension=DIMENSIONS,
            distanceMetric="cosine",
            # Filterable metadata is capped at 2 KB per vector, too small for the
            # chunk text. This can only be set when the index is created.
            metadataConfiguration={"nonFilterableMetadataKeys": ["text"]},
        )
    except vectors.exceptions.ConflictException:
        pass  # already exists


def page_chunks(text: str) -> list[tuple[str, str]]:
    """Return (text to embed, text to retrieve), keeping citations page-local."""
    if CHUNK_STRATEGY == "fixed":
        return [(chunk, chunk) for chunk in split(text)]
    if CHUNK_STRATEGY == "hierarchical":
        result = []
        for parent in split(text):
            # Embed smaller child windows, but return the surrounding parent.
            for start in range(0, len(parent), 500):
                child = parent[start:start + 500].strip()
                if child:
                    result.append((child, parent))
        return result
    if CHUNK_STRATEGY == "semantic":
        # Group adjacent sentences using cosine similarity of Titan embeddings.
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
        # Bound model inputs and metadata even when sentence punctuation is absent.
        sentences = [part for sentence in sentences for part in split(sentence)]
        with ThreadPoolExecutor(max_workers=8) as pool:
            embeddings = list(pool.map(embed, sentences))
        groups, current = [], ""
        previous = None
        threshold = float(os.environ.get("SEMANTIC_SIMILARITY", "0.7"))
        for sentence, vector in zip(sentences, embeddings):
            similarity = sum(a * b for a, b in zip(previous, vector)) if previous else 1.0
            if current and (similarity < threshold or len(current) + len(sentence) + 1 > CHUNK_CHARS):
                groups.append(current)
                current = ""
            current = (current + " " + sentence).strip()
            previous = vector
        if current:
            groups.append(current)
        return [(group, group) for group in groups]
    raise ValueError("CHUNK_STRATEGY must be fixed, hierarchical, or semantic")


def ingest(bucket: str, key: str) -> dict:
    with s3.get_object(Bucket=bucket, Key=key)["Body"] as body:
        reader = PdfReader(io.BytesIO(body.read()))

    # Chunk per page so every chunk has an exact page number to cite.
    chunks = [
        (page_number, i, embedding_text, stored_text)
        for page_number, page in enumerate(reader.pages, start=1)
        for i, (embedding_text, stored_text) in enumerate(page_chunks(page.extract_text() or ""))
    ]
    if not chunks:
        raise ValueError(f"No text in s3://{bucket}/{key} (scanned PDF? run OCR first)")

    with ThreadPoolExecutor(max_workers=8) as pool:
        embeddings = list(pool.map(lambda c: embed(c[2]), chunks))

    # Deterministic keys: re-ingesting the same PDF overwrites, never duplicates.
    source = f"s3://{bucket}/{key}"
    doc_id = hashlib.sha256(source.encode()).hexdigest()[:16]
    items = [
        {
            "key": f"{doc_id}-p{page}-c{i}",
            "data": {"float32": embedding},
            "metadata": {"source": source, "page": page, "text": stored_text},
        }
        for (page, i, embedding_text, stored_text), embedding in zip(chunks, embeddings)
    ]

    ensure_index()
    for n in range(0, len(items), PUT_BATCH):
        vectors.put_vectors(
            vectorBucketName=VECTOR_BUCKET,
            indexName=VECTOR_INDEX,
            vectors=items[n : n + PUT_BATCH],
        )
    return {"source": source, "pages": len(reader.pages), "chunks": len(items), "strategy": CHUNK_STRATEGY}


def lambda_handler(event, context):
    """Accepts an S3 trigger event, or {"bucket": "...", "key": "..."} for a manual run."""
    if "Records" in event:
        objects = [
            (r["s3"]["bucket"]["name"], unquote_plus(r["s3"]["object"]["key"]))
            for r in event["Records"]
        ]
    else:
        objects = [(event["bucket"], event["key"])]

    results = [ingest(bucket, key) for bucket, key in objects]
    print(json.dumps(results))
    return results
