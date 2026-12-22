# Chunking strategies

**AIP-C01 · Domain 1 · Skill 1.5.1 — document segmentation for retrieval**

Chunking divides source content into units that can be embedded and retrieved by a RAG system. Choosing the boundaries affects retrieval accuracy, context completeness, ingestion cost and generation token usage.

## Where chunking fits

```mermaid
flowchart LR
    A["Source document"] --> B["Parse text"]
    B --> C["Chunk text"]
    C --> D["Create embeddings"]
    D --> E[("Vector index")]
    Q["User query"] --> F["Find relevant chunks"]
    E --> F
    F --> G["Foundation model + context"]
    style C fill:#ffbf69,stroke:#b45309,color:#372000
```

## Locate the failing stage

| What happened in the same maintenance PDF | First change to try |
| --- | --- |
| Extracted torque values lost their table headers. | Choose a supported parser that preserves table structure. |
| A diagnostic code matches, but its procedure is split. | Try hierarchical chunking for a precise child match and broader parent context. |
| Exact article IDs and paragraph boundaries are required. | Use a custom transformation that reads the structure and records the IDs. Semantic chunking follows changes in meaning. |
| Passages are intact, but the answer needs several. | Tune the result count. Change chunk size when individual passages need more context. |

Neptune Analytics GraphRAG returns matching child chunks with hierarchical chunking. Regular Bedrock vector retrieval can replace children with parents. [GraphRAG behavior](https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base-build-graphs.html) · [RAG troubleshooting](knowledge-bases-and-rag.html)

## Visual comparison

Imagine a manual containing three subjects. Each letter represents a small unit of text from that subject.

```text
 Source     | A1 A2 A3 A4 | B1 B2 | C1 C2 C3 C4 |
               Accounts     Billing   Security

 Default    [ A1 A2 A3 ] [ A4 B1 B2 ] [ C1 C2 C3 ] [ C4 ]
            Approximate size, preserving sentence boundaries

 Fixed-size [ A1 A2 A3 A4 ] 
                       [ A4 B1 B2 C1 ] 
                                   [ C1 C2 C3 C4 ]
            Equal target size + shared boundary text

 Semantic   [ A1 A2 A3 A4 ] [ B1 B2 ] [ C1 C2 C3 C4 ]
            Variable lengths, topic-aware boundaries

 Hierarchy  [      Parent A      ] [Parent B] [      Parent C      ]
              [A1 A2] [A3 A4]      [B1 B2]      [C1 C2] [C3 C4]
                       Match ↑
            Return the broader Parent A for context

 None       [ A1 A2 A3 A4 B1 B2 C1 C2 C3 C4 ]
            One complete source file per chunk
```

These boundaries are illustrative. Actual Bedrock results depend on the parser, sentence boundaries and token settings.

## Side-by-side comparison

| Strategy | How boundaries are chosen | Best exam scenario | Main trade-off |
| --- | --- | --- | --- |
| **Default** | Roughly 300 tokens | Quick baseline for general documents | Limited control over chunk length |
| **Fixed-size** | Configured token cap and percentage overlap | Predictable ingestion, similar-sized text, cost-sensitive workloads | A topic may span multiple chunks |
| **Semantic** | Changes in meaning detected between sentences | Long, mixed-topic prose and reports | Extra model work during ingestion |
| **Hierarchical** | Larger parents containing smaller children | Manuals and policies requiring precise matches plus surrounding context | Parent context can increase prompt tokens |
| **No chunking** | Entire file | Pre-segmented FAQs or short records | Long files dilute relevance and can exceed model limits |
| **Custom Lambda** | Application-defined rules | Section IDs, domain-specific boundaries or custom chunk metadata | Additional implementation and maintenance |

## How to choose in an exam question

```mermaid
flowchart TD
    A["What does the scenario require?"] --> B{"Special segmentation or metadata rules?"}
    B -->|Yes| C["Custom Lambda"]
    B -->|No| D{"Files already divided into suitable units?"}
    D -->|Yes| E["No chunking"]
    D -->|No| F{"Precise matches with broader supporting context?"}
    F -->|Yes| G["Hierarchical"]
    F -->|No| H{"Boundaries based on topic changes?"}
    H -->|Yes| I["Semantic"]
    H -->|No| J{"Explicit size and overlap controls?"}
    J -->|Yes| K["Fixed-size"]
    J -->|No| L["Default"]
    classDef choice fill:#e4f3ec,stroke:#26734d,color:#17452f
    class C,E,G,I,K,L choice
```

## Bedrock configuration to remember

| Strategy | API value | Parameters |
| --- | --- | --- |
| Default | Omit chunking configuration | Approximately 300 tokens |
| Fixed-size | `FIXED_SIZE` | `maxTokens`, `overlapPercentage` |
| Semantic | `SEMANTIC` | `maxTokens`, `bufferSize`, `breakpointPercentileThreshold` |
| Hierarchical | `HIERARCHICAL` | Parent and child `maxTokens`, `overlapTokens` |
| No chunking | `NONE` | No chunk-size settings |
| Custom | Lambda transformation | `customTransformationConfiguration`, `POST_CHUNKING` |

### Tuning trade-offs

| Change | Likely effect |
| --- | --- |
| Smaller chunks | More precise matches, more fragments to retrieve and less context per match |
| Larger chunks | More surrounding context, potentially more irrelevant text and higher prompt cost |
| More overlap | Better continuity across boundaries, more duplicated text and embedding work |
| Higher semantic breakpoint percentile | Fewer topic splits and generally larger chunks |
| Larger semantic buffer | More neighboring sentences considered during boundary detection |

## Exam traps

- Hierarchical search matches a child and can replace it with its parent. Several child matches may collapse into one returned result.
- Fixed-size overlap is a percentage. Hierarchical overlap is an absolute token count.
- Custom ingestion can use no chunking followed by a Lambda transformation when your code owns the segmentation.
- Changing the chunking strategy of a connected Bedrock data source requires a new data source and ingestion.
- These text chunking settings do not govern native multimodal embeddings. Audio and video have their own model-level segmentation.
- Semantic chunking is available for customer-managed knowledge bases. Amazon Bedrock Managed Knowledge Bases currently exclude that strategy.

## Quick revision questions

| Scenario | Answer | Why |
| --- | --- | --- |
| Retrieve a specific error code but provide its full troubleshooting procedure. | **Hierarchical** | Precise child match with larger parent context. |
| Split a research report wherever the discussion shifts subject. | **Semantic** | Boundaries follow the meaning of the text. |
| Process a large collection of uniformly formatted documents using controlled token sizes. | **Fixed-size** | Predictable chunk size and overlap. |
| Every FAQ already exists in a separate, short file. | **No chunking** | The file is the intended retrieval unit. |
| Keep each business policy clause intact and attach its policy ID to metadata. | **Custom Lambda** | Application-specific segmentation and metadata. |
| Establish a baseline without configuring segmentation parameters. | **Default** | Bedrock supplies standard chunking. |

## Limits and gotchas

- Knowledge Bases returns up to five results by default. `numberOfResults` can be set up to 100. Hierarchical chunking can return fewer parents than the requested number of children.
- Audio and video chunk durations can be configured from 1 to 30 seconds where supported. The default is 5 seconds.
- Check the parser first when tables or figures disappear. Changing chunk size cannot restore content lost during parsing.

See [retrieval configuration](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_KnowledgeBaseVectorSearchConfiguration.html) and [chunking limits](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-chunking.html).

## Practice in this repository

The [PDF RAG example](../../rag/README.md#parsing-and-chunking) implements fixed, hierarchical and semantic strategies in Lambda using a custom ingestion pipeline.

## AWS references

- [AIP-C01 exam guide](https://docs.aws.amazon.com/pdfs/aws-certification/latest/ai-professional-01/ai-professional-01.pdf), Skill 1.5.1.
- [Bedrock Knowledge Bases — content chunking](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-chunking.html)
- [Bedrock — customize data-source ingestion](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-data-source-customize-ingestion.html)
- [Bedrock Managed Knowledge Bases — ingestion options](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-managed-customize-ingestion.html)
