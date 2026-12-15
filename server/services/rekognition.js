import { cliCommon, cliLines, cost, pySession, sampleChips, sampleFile, shArg, shJson } from './helpers.js';

const API_DOCS = 'https://docs.aws.amazon.com/rekognition/latest/APIReference';
const CLI_DOCS = 'https://docs.aws.amazon.com/cli/latest/reference/rekognition';

/** All four calls are billed per image analyzed (first 1M images a month). */
const PER_IMAGE = cost('$0.00125 per image', 'Asia Pacific (Mumbai): $1.25 per 1,000 images for the first million a month.');

const imageField = (tip) => ({
  name: 'image',
  label: 'Image',
  type: 'text',
  group: 'prompt',
  preview: 'image',
  default: sampleFile('images/dog.jpg'),
  samples: sampleChips([['images/dog.jpg', 'Dog'], ['images/street-sign.jpg', 'Street sign'], ['images/people.jpg', 'Group of people']]),
  placeholder: 'C:\\photos\\dog.jpg   or   s3://my-bucket/photos/dog.jpg',
  help: `${tip} Or use your own: a JPEG/PNG path on this computer (sent as bytes) or an s3:// object in this region.`,
});
const confidenceField = (def) => ({ name: 'minConfidence', label: 'Min confidence', type: 'range', min: 0, max: 100, step: 5, default: def });

/** Python that builds the `image` argument from a local path or an s3:// URI. */
function pyImage(image) {
  if (image.startsWith('s3://')) {
    const [bucket, ...key] = image.slice(5).split('/');
    return `# The image stays in S3; Rekognition reads it from there.
image = {"S3Object": {"Bucket": ${JSON.stringify(bucket)}, "Name": ${JSON.stringify(key.join('/'))}}}`;
  }
  return `IMAGE_PATH = ${JSON.stringify(image)}

# Send the file's bytes (JPEG or PNG, up to 5 MB).
with open(IMAGE_PATH, "rb") as f:
    image = {"Bytes": f.read()}`;
}

/** The CLI flag for the same image. */
function cliImage(image) {
  if (image.startsWith('s3://')) {
    const [bucket, ...key] = image.slice(5).split('/');
    return `--image ${shJson({ S3Object: { Bucket: bucket, Name: key.join('/') } })}`;
  }
  return `--image-bytes ${shArg(`fileb://${image}`)}`;
}

/** Build an operation; `call` is the boto3 method, `kwargs` its extra Python args, `flags` its extra CLI flags. */
function op({ id, summary, iam, concepts, tryThis, fields, tip, call, cliName, resultKey, kwargs = () => [], flags = () => [] }) {
  return {
    id,
    title: id,
    api: id,
    summary,
    cost: PER_IMAGE,
    iam,
    docs: `${API_DOCS}/API_${id}.html`,
    cliDocs: `${CLI_DOCS}/${cliName}.html`,
    concepts,
    tryThis,
    fields: () => [imageField(tip), ...fields],
    python(ctx, p) {
      const extra = kwargs(p).map((k) => `    ${k},`).join('\n');
      return `${pySession(ctx, { client: { var: 'rekognition', service: 'rekognition' } })}
${pyImage(p.image)}

response = rekognition.${call}(
    Image=image,${extra ? `\n${extra}` : ''}
)

print(json.dumps({${JSON.stringify(resultKey)}: response[${JSON.stringify(resultKey)}]}, indent=2))
`;
    },
    cli(ctx, p) {
      return cliLines([`aws rekognition ${cliName}`, cliImage(p.image), ...flags(p), ...cliCommon(ctx)]);
    },
  };
}

const IMAGE_CONCEPT = 'The image is passed either as raw `Bytes` or as an `S3Object`. With boto3 you send the bytes yourself; with the CLI use `--image-bytes fileb://path`.';

const detectLabels = op({
  id: 'DetectLabels',
  summary: 'Identify objects, scenes and concepts in an image (Dog, Beach, Car...).',
  iam: 'rekognition:DetectLabels',
  call: 'detect_labels',
  cliName: 'detect-labels',
  resultKey: 'Labels',
  tip: 'The sample dog photo shows labels with parents.',
  fields: [{ name: 'maxLabels', label: 'Max labels', type: 'number', min: 1, max: 100, step: 1, default: 10 }, confidenceField(70)],
  kwargs: (p) => [`MaxLabels=${p.maxLabels}`, `MinConfidence=${p.minConfidence}`],
  flags: (p) => [`--max-labels ${p.maxLabels}`, `--min-confidence ${p.minConfidence}`],
  concepts: [
    'Returns `Labels`, each with a `Name`, a `Confidence` (0-100), its `Parents` in a taxonomy (Dog → Pet → Animal) and, for countable objects, bounding-box `Instances`.',
    IMAGE_CONCEPT,
    '`MinConfidence` filters out weak guesses; raise it for fewer, safer labels.',
  ],
  tryThis: ['Run it on a busy photo, then lower Min confidence to 30 and compare.', 'Look at `Parents`: one label gives you its whole category chain.'],
});

const detectText = op({
  id: 'DetectText',
  summary: 'Read text that appears in an image (signs, labels, screenshots): OCR.',
  iam: 'rekognition:DetectText',
  call: 'detect_text',
  cliName: 'detect-text',
  resultKey: 'TextDetections',
  tip: 'Pick the street sign sample.',
  fields: [],
  concepts: [
    'Returns `TextDetections` of two `Type`s: `LINE` (a line of text) and `WORD` (each word). Each has `DetectedText`, `Confidence` and a `Geometry` bounding box.',
    IMAGE_CONCEPT,
    'Best for text in natural scenes and screenshots. For scanned documents, forms and tables use Textract.',
  ],
  tryThis: ['Try a photo of a street sign or a product label.', 'Compare how LINE and WORD detections relate (ParentId).'],
});

const detectFaces = op({
  id: 'DetectFaces',
  summary: 'Find faces and describe them: position, estimated age range, emotions, smile, glasses.',
  iam: 'rekognition:DetectFaces',
  call: 'detect_faces',
  cliName: 'detect-faces',
  resultKey: 'FaceDetails',
  tip: 'Pick the group of people sample.',
  fields: [{ name: 'attributes', label: 'Attributes', type: 'select', options: [{ value: 'DEFAULT', label: 'DEFAULT (basic)' }, { value: 'ALL', label: 'ALL (age, emotions, ...)' }], default: 'ALL' }],
  kwargs: (p) => [`Attributes=[${JSON.stringify(p.attributes)}]`],
  flags: (p) => [`--attributes ${shArg(p.attributes)}`],
  concepts: [
    'Returns one `FaceDetails` entry per face: `BoundingBox`, `Confidence`, and with `ALL` an `AgeRange`, `Emotions`, `Smile`, `Eyeglasses`, `Gender`...',
    'This only **detects** faces. It does not identify who they are (that is face search against a collection, a separate feature).',
    IMAGE_CONCEPT,
    'Facial attributes are estimates, not facts: treat them as signals and consider the privacy and fairness implications.',
  ],
  tryThis: ['Use a group photo: you get one entry per face.', 'Switch Attributes to DEFAULT and see what disappears.'],
});

const moderation = op({
  id: 'DetectModerationLabels',
  summary: 'Flag unsafe or inappropriate content in an image, with category labels.',
  iam: 'rekognition:DetectModerationLabels',
  call: 'detect_moderation_labels',
  cliName: 'detect-moderation-labels',
  resultKey: 'ModerationLabels',
  tip: 'Any sample works: expect an empty list.',
  fields: [confidenceField(50)],
  kwargs: (p) => [`MinConfidence=${p.minConfidence}`],
  flags: (p) => [`--min-confidence ${p.minConfidence}`],
  concepts: [
    'Returns `ModerationLabels` with a `Name`, a `ParentName` (the broad category) and `Confidence`. An **empty list means nothing was flagged**.',
    IMAGE_CONCEPT,
    'Use it to screen user uploads before showing them; send borderline scores to human review.',
  ],
  tryThis: ['Run it on an ordinary photo: expect an empty list.', 'Change Min confidence to see how the threshold changes what is reported.'],
});

export default {
  id: 'rekognition',
  name: 'Amazon Rekognition',
  short: 'Rekognition',
  description: 'Image analysis: labels, text, faces and content moderation, from a local file or S3.',
  docs: 'https://docs.aws.amazon.com/rekognition/latest/dg/what-is.html',
  operations: [detectLabels, detectText, detectFaces, moderation],
};
