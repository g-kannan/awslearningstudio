import { existsSync } from 'node:fs';
import { cliCommon, cliLines, cost, pySession, sampleChips, sampleFile, shArg, shJson } from './helpers.js';

const API_DOCS = 'https://docs.aws.amazon.com/textract/latest/dg/API';
const CLI_DOCS = 'https://docs.aws.amazon.com/cli/latest/reference/textract';

const documentField = {
  name: 'document',
  label: 'Document image',
  type: 'text',
  group: 'prompt',
  preview: 'image',
  default: sampleFile('documents/invoice.png'),
  samples: sampleChips([['documents/invoice.png', 'Sample invoice']]),
  placeholder: 'C:\\scans\\receipt.png   or   s3://my-bucket/scans/receipt.png',
  help: 'A JPEG or PNG on this computer (sent as bytes), or an s3:// object in this region (JPEG, PNG, or a one-page PDF/TIFF).',
};

/** Python that builds the `document` argument from a local path or an s3:// URI. */
function pyDocument(doc) {
  if (doc.startsWith('s3://')) {
    const [bucket, ...key] = doc.slice(5).split('/');
    return `# The document stays in S3; Textract reads it from there.
document = {"S3Object": {"Bucket": ${JSON.stringify(bucket)}, "Name": ${JSON.stringify(key.join('/'))}}}`;
  }
  return `DOCUMENT_PATH = ${JSON.stringify(doc)}

# Send the file's bytes (JPEG or PNG, up to 5 MB).
with open(DOCUMENT_PATH, "rb") as f:
    document = {"Bytes": f.read()}`;
}

/**
 * CLI lines for the document. `--document` cannot take `fileb://` inside it, so a local file only works through a
 * JSON file holding its base64 bytes (the bundled sample ships one: `<file>.json`). Otherwise it becomes a how-to.
 */
function cliDocument(doc) {
  if (doc.startsWith('s3://')) {
    const [bucket, ...key] = doc.slice(5).split('/');
    return { flag: `--document ${shJson({ S3Object: { Bucket: bucket, Name: key.join('/') } })}`, note: '' };
  }
  if (existsSync(`${doc}.json`)) {
    return {
      flag: `--document ${shArg(`file://${doc}.json`)}`,
      note: '# The CLI takes local bytes as base64 inside a JSON file: {"Bytes": "<base64>"}. invoice.png.json is that file for the sample.\n',
    };
  }
  return {
    flag: `--document ${shJson({ S3Object: { Bucket: 'YOUR-BUCKET', Name: 'your-document.png' } })}`,
    note: '# The AWS CLI cannot send a local file to Textract (no fileb:// inside --document), so it reads from S3.\n# Upload your file, then set Document above to s3://bucket/key. Python can send a local file directly.\n',
  };
}

const JPEG_PNG = 'Pass the document as raw `Bytes` (JPEG or PNG, up to 5 MB) or as an `S3Object`. Multi-page PDFs and TIFFs need the asynchronous `Start...` APIs.';

const detectText = {
  id: 'DetectDocumentText',
  title: 'DetectDocumentText',
  api: 'DetectDocumentText',
  summary: 'Read all the printed or handwritten text in a document image (OCR), line by line.',
  cost: cost('$0.0015 per page', 'Asia Pacific (Mumbai): $1.50 per 1,000 pages for the first million a month.'),
  iam: 'textract:DetectDocumentText',
  docs: `${API_DOCS}_DetectDocumentText.html`,
  cliDocs: `${CLI_DOCS}/detect-document-text.html`,
  concepts: [
    'Returns `Blocks`: a `PAGE`, then `LINE`s, and each line\'s `WORD`s, linked by `Relationships`. Every block has the `Text`, a `Confidence` and a `Geometry` box.',
    'It reads text only. It does not know that "Invoice No:" is a label for "INV-2026-0042": that is **AnalyzeDocument** (forms).',
    JPEG_PNG,
    'Compare with Rekognition `DetectText`: that one is for text in photos (signs, shirts); Textract is built for documents.',
  ],
  tryThis: ['Run it on the sample invoice, then on your own scan or a photo of a page.', 'In the console, find a WORD block and follow its ID back through `Relationships` to its LINE.'],
  fields: () => [documentField],
  python(ctx, p) {
    return `${pySession(ctx, { client: { var: 'textract', service: 'textract' } })}
${pyDocument(p.document)}

response = textract.detect_document_text(Document=document)

# Blocks are PAGE > LINE > WORD. Lines are usually what you want.
lines = [{"Text": b["Text"], "Confidence": round(b["Confidence"], 1)} for b in response["Blocks"] if b["BlockType"] == "LINE"]
print(json.dumps({"Lines": lines}, indent=2))
`;
  },
  cli(ctx, p) {
    const { flag, note } = cliDocument(p.document);
    return `${note}${cliLines([
      'aws textract detect-document-text',
      flag,
      "--query '{Lines: Blocks[?BlockType==`LINE`].{Text: Text, Confidence: Confidence}}'",
      ...cliCommon(ctx),
    ])}`;
  },
};

const analyzeDocument = {
  id: 'AnalyzeDocument',
  title: 'AnalyzeDocument',
  api: 'AnalyzeDocument',
  summary: 'Understand structure: form fields as key/value pairs, and tables as rows and columns.',
  cost: cost('$0.065 per page (forms + tables)', 'Asia Pacific (Mumbai), per page: forms $0.05, tables $0.015, both $0.065. Queries, layout and signatures are extra features that cost more.'),
  iam: 'textract:AnalyzeDocument',
  docs: `${API_DOCS}_AnalyzeDocument.html`,
  cliDocs: `${CLI_DOCS}/analyze-document.html`,
  concepts: [
    '`FeatureTypes` chooses what to extract, and what you pay for: `FORMS` finds key/value pairs ("Invoice No:" → "INV-2026-0042"), `TABLES` finds tables and their cells.',
    'The response is a flat list of `Blocks` joined by `Relationships`: a `KEY_VALUE_SET` points at its value block, and a `TABLE` points at its `CELL`s, which point at `WORD`s. The Python code walks those links for you.',
    JPEG_PNG,
    'Other features exist (`QUERIES` to ask questions, `LAYOUT`, `SIGNATURES`); each is billed separately.',
  ],
  tryThis: ['Run it on the sample invoice: the form fields and the item table both come back.', 'Untick Forms or Tables and see what disappears (and the price drops).'],
  fields: () => [
    documentField,
    { name: 'forms', label: 'Forms (key/value pairs)', type: 'checkbox', default: true },
    { name: 'tables', label: 'Tables', type: 'checkbox', default: true },
  ],
  python(ctx, p) {
    const features = [p.tables && 'TABLES', p.forms && 'FORMS'].filter(Boolean);
    if (!features.length) features.push('TABLES', 'FORMS');
    return `${pySession(ctx, { client: { var: 'textract', service: 'textract' } })}
${pyDocument(p.document)}

response = textract.analyze_document(Document=document, FeatureTypes=${JSON.stringify(features)})
blocks = {b["Id"]: b for b in response["Blocks"]}


def children(block, rel_type="CHILD"):
    for rel in block.get("Relationships", []):
        if rel["Type"] == rel_type:
            yield from (blocks[i] for i in rel["Ids"])


def text_of(block):
    """Join the words under a block (a checked box reads as [x])."""
    parts = []
    for child in children(block):
        if child["BlockType"] == "WORD":
            parts.append(child["Text"])
        elif child["BlockType"] == "SELECTION_ELEMENT" and child["SelectionStatus"] == "SELECTED":
            parts.append("[x]")
    return " ".join(parts)


key_values = []
for b in response["Blocks"]:
    if b["BlockType"] == "KEY_VALUE_SET" and "KEY" in b.get("EntityTypes", []):
        value = " ".join(text_of(v) for v in children(b, "VALUE"))
        key_values.append({"Key": text_of(b), "Value": value, "Confidence": round(b["Confidence"], 1)})

cells = []
tables = [b for b in response["Blocks"] if b["BlockType"] == "TABLE"]
for number, table in enumerate(tables, start=1):
    for cell in children(table):
        cells.append({"Table": number, "Row": cell["RowIndex"], "Column": cell["ColumnIndex"], "Text": text_of(cell)})

print(json.dumps({"KeyValues": key_values, "TableCells": cells}, indent=2))
`;
  },
  cli(ctx, p) {
    const features = [p.tables && 'TABLES', p.forms && 'FORMS'].filter(Boolean);
    if (!features.length) features.push('TABLES', 'FORMS');
    const { flag, note } = cliDocument(p.document);
    return `${note}${cliLines([
      'aws textract analyze-document',
      flag,
      `--feature-types ${features.join(' ')}`,
      ...cliCommon(ctx),
    ])}`;
  },
};

const analyzeExpense = {
  id: 'AnalyzeExpense',
  title: 'AnalyzeExpense',
  api: 'AnalyzeExpense',
  summary: 'Pull the vendor, dates, totals and line items out of an invoice or receipt, already normalized.',
  cost: cost('$0.01 per page', 'Asia Pacific (Mumbai): $10 per 1,000 pages for the first million a month.'),
  iam: 'textract:AnalyzeExpense',
  docs: `${API_DOCS}_AnalyzeExpense.html`,
  cliDocs: `${CLI_DOCS}/analyze-expense.html`,
  concepts: [
    'A purpose-built model for invoices and receipts. It returns `SummaryFields` (`VENDOR_NAME`, `INVOICE_RECEIPT_DATE`, `TOTAL`, `TAX`...) and `LineItemGroups` with each line\'s `ITEM`, `QUANTITY` and `PRICE`.',
    'Fields have a normalized `Type` (what it is) separate from the `LabelDetection` (what the document called it), so "Total Due" and "Amount Payable" both become `TOTAL`.',
    JPEG_PNG,
    'Cheaper and more direct than AnalyzeDocument when the document is an invoice or receipt.',
  ],
  tryThis: ['Run it on the sample invoice and compare `Type` with the original label.', 'Try a photo of a real shop receipt.'],
  fields: () => [documentField],
  python(ctx, p) {
    return `${pySession(ctx, { client: { var: 'textract', service: 'textract' } })}
${pyDocument(p.document)}

response = textract.analyze_expense(Document=document)
doc = response["ExpenseDocuments"][0]  # one entry per page

summary = [
    {
        "Type": f["Type"]["Text"],  # normalized name, e.g. TOTAL
        "Label": f.get("LabelDetection", {}).get("Text", ""),  # what the document printed
        "Value": f["ValueDetection"]["Text"],
        "Confidence": round(f["ValueDetection"]["Confidence"], 1),
    }
    for f in doc["SummaryFields"]
]

line_items = []
for group in doc.get("LineItemGroups", []):
    for line in group["LineItems"]:
        line_items.append({f["Type"]["Text"]: f["ValueDetection"]["Text"] for f in line["LineItemExpenseFields"]})

print(json.dumps({"SummaryFields": summary, "LineItems": line_items}, indent=2))
`;
  },
  cli(ctx, p) {
    const { flag, note } = cliDocument(p.document);
    return `${note}${cliLines([
      'aws textract analyze-expense',
      flag,
      "--query '{SummaryFields: ExpenseDocuments[0].SummaryFields[].{Type: Type.Text, Label: LabelDetection.Text, Value: ValueDetection.Text}}'",
      ...cliCommon(ctx),
    ])}`;
  },
};

export default {
  id: 'textract',
  name: 'Amazon Textract',
  short: 'Textract',
  description: 'Document understanding: read text, form fields, tables, and invoice or receipt fields from images.',
  docs: 'https://docs.aws.amazon.com/textract/latest/dg/what-is.html',
  operations: [detectText, analyzeDocument, analyzeExpense],
};
