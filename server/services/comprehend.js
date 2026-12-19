import { cliCommon, cliLines, cost, pySession, pyStr, shArg } from './helpers.js';

/** Both calls are billed per 100-character unit, with a 3-unit (300 character) minimum per request. */
const PER_UNIT = cost('$0.0003 for short text', 'Asia Pacific (Mumbai): $0.0001 per 100 characters, 300 characters minimum per request. The sample text costs the $0.0003 minimum; 10,000 characters is $0.01.');

const API_DOCS = 'https://docs.aws.amazon.com/comprehend/latest/APIReference';
const CLI_DOCS = 'https://docs.aws.amazon.com/cli/latest/reference/comprehend';

const SAMPLE_TEXT =
  "Hi, I'm Priya Sharma. You can reach me at +91 98765 43210 or priya.sharma@example.com. " +
  'My card number is 4111 1111 1111 1111 and I live at 12 MG Road, Bengaluru. I joined Amazon on 5 March 2021.';

const langOptions = (codes) => codes.map((c) => ({ value: c, label: c }));
const textField = { name: 'text', label: 'Text to analyze', type: 'textarea', group: 'prompt', rows: 8, default: SAMPLE_TEXT, help: 'Up to 100 KB. Try your own text.' };

const pyHeader = (ctx, p) => `${pySession(ctx, { client: { var: 'comprehend', service: 'comprehend' } })}
text = ${pyStr(p.text)}
`;

const detectPii = {
  id: 'DetectPiiEntities',
  title: 'DetectPiiEntities',
  api: 'DetectPiiEntities',
  summary: 'Find personally identifiable information (names, emails, phone and card numbers, addresses...) in text.',
  annotate: true, // the UI highlights the returned spans in the source text
  cost: PER_UNIT,
  iam: 'comprehend:DetectPiiEntities',
  docs: `${API_DOCS}/API_DetectPiiEntities.html`,
  cliDocs: `${CLI_DOCS}/detect-pii-entities.html`,
  concepts: [
    'Returns a list of `Entities`, each with a `Type` (NAME, EMAIL, PHONE, CREDIT_DEBIT_NUMBER, ADDRESS...), a confidence `Score`, and `BeginOffset` / `EndOffset` character positions.',
    'The text itself is not returned, only positions: that is what you use to redact or mask it (the Python code does this).',
    'Only English (`en`) and Spanish (`es`) are supported for PII detection.',
    'Synchronous and limited to 100 KB of text. For large document sets use the asynchronous `StartPiiEntitiesDetectionJob`.',
  ],
  tryThis: [
    'Replace the sample with your own text, such as a support ticket or a log line.',
    'Add an Aadhaar-like or passport number and see what is (and is not) recognized.',
    'Compare with DetectEntities: general entities (organizations, dates) versus PII types.',
  ],
  fields: () => [textField, { name: 'piiLanguage', label: 'Language', type: 'select', options: langOptions(['en', 'es']), default: 'en' }],
  python(ctx, p) {
    return `${pyHeader(ctx, p)}
response = comprehend.detect_pii_entities(Text=text, LanguageCode=${JSON.stringify(p.piiLanguage)})

# The response has positions, not the values. Use them to redact (replace from the end so offsets stay valid).
redacted = text
for e in sorted(response["Entities"], key=lambda e: e["BeginOffset"], reverse=True):
    redacted = redacted[: e["BeginOffset"]] + f"[{e['Type']}]" + redacted[e["EndOffset"] :]

print(json.dumps({"Entities": response["Entities"], "RedactedText": redacted}, indent=2))
`;
  },
  cli(ctx, p) {
    return cliLines(['aws comprehend detect-pii-entities', `--text ${shArg(p.text)}`, `--language-code ${shArg(p.piiLanguage)}`, ...cliCommon(ctx)]);
  },
};

const detectEntities = {
  id: 'DetectEntities',
  title: 'DetectEntities',
  api: 'DetectEntities',
  summary: 'Find people, organizations, places, dates, quantities and other named entities in text.',
  annotate: true,
  cost: PER_UNIT,
  iam: 'comprehend:DetectEntities',
  docs: `${API_DOCS}/API_DetectEntities.html`,
  cliDocs: `${CLI_DOCS}/detect-entities.html`,
  concepts: [
    'Returns `Entities` with a `Type` (PERSON, ORGANIZATION, LOCATION, DATE, QUANTITY, COMMERCIAL_ITEM, EVENT, TITLE, OTHER), `Text`, `Score` and offsets.',
    'Unlike PII detection, it supports many languages (en, es, fr, de, it, pt, ja, ko, hi, ar, zh, zh-TW).',
    'You pick the language; Comprehend can also detect it for you with `DetectDominantLanguage`.',
    'For domain-specific entities (product names, part numbers) train a custom entity recognizer.',
  ],
  tryThis: [
    'Switch the sample to another language and set Language to match.',
    'Paste a news paragraph and see how many entity types come back.',
    'Lower your attention to Score: low-confidence entities are often noise.',
  ],
  fields: () => [textField, { name: 'language', label: 'Language', type: 'select', options: langOptions(['en', 'es', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'hi', 'ar', 'zh', 'zh-TW']), default: 'en' }],
  python(ctx, p) {
    return `${pyHeader(ctx, p)}
response = comprehend.detect_entities(Text=text, LanguageCode=${JSON.stringify(p.language)})

print(json.dumps({"Entities": response["Entities"]}, indent=2))
`;
  },
  cli(ctx, p) {
    return cliLines(['aws comprehend detect-entities', `--text ${shArg(p.text)}`, `--language-code ${shArg(p.language)}`, ...cliCommon(ctx)]);
  },
};

export default {
  id: 'comprehend',
  name: 'Amazon Comprehend',
  short: 'Comprehend',
  description: 'Natural-language analysis: find PII and named entities in text.',
  docs: 'https://docs.aws.amazon.com/comprehend/latest/dg/what-is.html',
  operations: [detectPii, detectEntities],
};
