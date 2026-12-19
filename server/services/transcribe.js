import path from 'node:path';
import { cliCommon, cliLines, cost, pySession, pyStr, sampleChips, sampleFile, shArg } from './helpers.js';

const FREE = cost('free', 'Status and list calls are not billed.');
const PER_MINUTE = cost(
  '$0.006 per audio minute',
  'Asia Pacific (Mumbai), batch: $0.0001 per second of audio, billed per second with a 15-second minimum per request. The 15 s greeting costs about $0.0016, the 41 s conversation about $0.0041.',
);

/** Where the sample goes in your bucket. */
const UPLOAD_PREFIX = 'learning-studio/';

const API_DOCS = 'https://docs.aws.amazon.com/transcribe/latest/APIReference';
const CLI_DOCS = 'https://docs.aws.amazon.com/cli/latest/reference/transcribe';

const AUTO = 'auto';
const LANGUAGES = [
  [AUTO, 'Identify automatically'],
  ['en-US', 'English (US)'], ['en-IN', 'English (India)'], ['en-GB', 'English (UK)'], ['hi-IN', 'Hindi'],
  ['es-US', 'Spanish (US)'], ['fr-FR', 'French'], ['de-DE', 'German'], ['ja-JP', 'Japanese'],
].map(([value, label]) => ({ value, label }));

/** Job names are unique per account and region, so each page load gets a fresh default. */
const defaultJobName = `studio-${Date.now().toString(36)}`;

const jobNameField = { name: 'jobName', label: 'Job name', type: 'text', group: 'prompt', default: defaultJobName, help: 'Must be unique in this account and region. Change it to run again.' };

const upload = {
  id: 'UploadSampleMedia',
  label: 'Upload sample',
  title: 'Upload a sample to S3 (step 1)',
  api: 'S3 PutObject',
  summary: 'Transcribe reads audio from S3, so first copy a bundled sample (or your own file) into one of your buckets.',
  cost: cost('negligible','A ~1 MB object costs a tiny fraction of a cent to store and upload.'),
  iam: 's3:PutObject (on your bucket)',
  docs: 'https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutObject.html',
  cliDocs: 'https://docs.aws.amazon.com/cli/latest/reference/s3/cp.html',
  concepts: [
    'Transcribe cannot read files from your computer: the media must already be in **S3, in the same region** as the job.',
    'This step uploads one file to `learning-studio/<name>` in a bucket **you name**. The studio never creates buckets. Make one first if you need to: `aws s3 mb s3://my-unique-name --region <your region>`.',
    'It prints the `s3://` URI to paste into **StartTranscriptionJob**. Delete the object when you are done to leave nothing behind.',
    'The bundled samples are synthetic speech made on this machine (`samples/audio`): a 15 s single-speaker greeting and a 41 s two-person phone call, good for speaker labels.',
  ],
  tryThis: ['Upload `conversation.wav`, start a job with speaker labels on, then read the result in GetTranscriptionJob.', 'Use your own recording: any mp3, mp4, wav, flac, m4a or ogg path works.'],
  fields: () => [
    {
      name: 'localFile', label: 'Audio file on this computer', type: 'text', group: 'prompt', preview: 'audio', default: sampleFile('audio/greeting.wav'),
      samples: sampleChips([['audio/greeting.wav', 'Greeting (15 s)'], ['audio/conversation.wav', 'Phone call, 2 speakers (41 s)']]),
      help: 'Pick a sample or type the path of your own file.',
    },
    { name: 'bucket', label: 'Your S3 bucket', type: 'text', default: '', placeholder: 'an existing bucket in your region', help: 'Must already exist, in the same region as this page.' },
  ],
  python(ctx, p) {
    const key = `${UPLOAD_PREFIX}${path.posix.basename(p.localFile.replace(/\\/g, '/'))}`;
    return `${pySession(ctx, { client: { var: 's3', service: 's3' } })}
BUCKET = ${pyStr(p.bucket)}
FILE = ${pyStr(p.localFile)}
KEY = ${pyStr(key)}

s3.upload_file(FILE, BUCKET, KEY)

# Paste this into StartTranscriptionJob's "Media file".
print(json.dumps({"MediaFileUri": f"s3://{BUCKET}/{KEY}"}, indent=2))
`;
  },
  cli(ctx, p) {
    const key = `${UPLOAD_PREFIX}${path.posix.basename(p.localFile.replace(/\\/g, '/'))}`;
    return cliLines(['aws s3 cp', shArg(p.localFile), shArg(`s3://${p.bucket}/${key}`), ...cliCommon(ctx, { output: false })]);
  },
};

const startJob = {
  id: 'StartTranscriptionJob',
  title: 'StartTranscriptionJob',
  api: 'StartTranscriptionJob',
  summary: 'Start an asynchronous job that turns an audio or video file in S3 into text.',
  cost: PER_MINUTE,
  iam: 'transcribe:StartTranscriptionJob (plus s3:GetObject on the media file)',
  docs: `${API_DOCS}/API_StartTranscriptionJob.html`,
  cliDocs: `${CLI_DOCS}/start-transcription-job.html`,
  concepts: [
    'Transcription is **asynchronous**: Start returns immediately with status `IN_PROGRESS`. Poll `GetTranscriptionJob` until it is `COMPLETED`.',
    'The media must be in **S3 in the same region** as the job (mp3, mp4, wav, flac, m4a, ogg, webm, amr). The format is detected for you.',
    'Give a `LanguageCode`, or set `IdentifyLanguage` and let Transcribe detect it.',
    '`ShowSpeakerLabels` (diarization) tags who said what. Without an `OutputBucketName` the transcript is kept in a service-managed bucket and you get a temporary URL.',
    'Live audio uses a different API, streaming transcription (HTTP/2 or WebSocket), which needs an SDK and a microphone, so it is not shown here.',
  ],
  tryThis: [
    'Upload a short recording to a bucket in this region and paste its s3:// URI.',
    'Turn on speaker labels for a conversation, then read the result in GetTranscriptionJob.',
    'Run Start twice with the same job name to see the ConflictException.',
  ],
  fields: () => [
    jobNameField,
    { name: 'mediaUri', label: 'Media file (S3 URI)', type: 'text', group: 'prompt', default: 's3://YOUR-BUCKET/learning-studio/greeting.wav', help: 'Paste the URI printed by "Upload sample", or any audio/video file in S3 in the same region as this page.' },
    { name: 'transcribeLanguage', label: 'Language', type: 'select', options: LANGUAGES, default: 'en-US' },
    { name: 'speakerLabels', label: 'Label speakers (2 max)', type: 'checkbox', default: false },
  ],
  python(ctx, p) {
    const auto = p.transcribeLanguage === AUTO;
    return `${pySession(ctx, { client: { var: 'transcribe', service: 'transcribe' } })}
response = transcribe.start_transcription_job(
    TranscriptionJobName=${JSON.stringify(p.jobName)},   # unique per account and region
    Media={"MediaFileUri": ${JSON.stringify(p.mediaUri)}},   # must be in S3, same region${
      auto ? '\n    IdentifyLanguage=True,' : `\n    LanguageCode=${JSON.stringify(p.transcribeLanguage)},`
    }${p.speakerLabels ? '\n    Settings={"ShowSpeakerLabels": True, "MaxSpeakerLabels": 2},' : ''}
)

# Returns straight away: the job runs in the background. Poll GetTranscriptionJob for the result.
print(json.dumps(response["TranscriptionJob"], indent=2, default=str))
`;
  },
  cli(ctx, p) {
    return cliLines([
      'aws transcribe start-transcription-job',
      `--transcription-job-name ${shArg(p.jobName)}`,
      `--media ${shArg(`MediaFileUri=${p.mediaUri}`)}`,
      p.transcribeLanguage === AUTO ? '--identify-language' : `--language-code ${shArg(p.transcribeLanguage)}`,
      ...(p.speakerLabels ? ['--settings ShowSpeakerLabels=true,MaxSpeakerLabels=2'] : []),
      ...cliCommon(ctx),
    ]);
  },
};

const getJob = {
  id: 'GetTranscriptionJob',
  title: 'GetTranscriptionJob',
  api: 'GetTranscriptionJob',
  summary: 'Check a job, and read the transcript once it has completed.',
  cost: FREE,
  iam: 'transcribe:GetTranscriptionJob',
  docs: `${API_DOCS}/API_GetTranscriptionJob.html`,
  cliDocs: `${CLI_DOCS}/get-transcription-job.html`,
  concepts: [
    '`TranscriptionJobStatus` moves `QUEUED` → `IN_PROGRESS` → `COMPLETED` (or `FAILED`, with a `FailureReason`).',
    'When completed, `Transcript.TranscriptFileUri` is a temporary URL to a JSON file with the text, word timings and confidence.',
    'The Python code downloads that file and prints the plain transcript, so you can see the result right away.',
  ],
  tryThis: ['Poll a job you started: watch the status change.', 'Open the JSON the URL points to: it has per-word start/end times.'],
  fields: () => [jobNameField],
  python(ctx, p) {
    return `${pySession(ctx, { client: { var: 'transcribe', service: 'transcribe' }, extraImports: ['import urllib.request'] })}
job = transcribe.get_transcription_job(TranscriptionJobName=${JSON.stringify(p.jobName)})["TranscriptionJob"]
result = {"TranscriptionJob": job}

if job["TranscriptionJobStatus"] == "COMPLETED":
    # TranscriptFileUri is a temporary link to the transcript JSON.
    with urllib.request.urlopen(job["Transcript"]["TranscriptFileUri"]) as f:
        result["Transcript"] = json.load(f)["results"]["transcripts"][0]["transcript"]

print(json.dumps(result, indent=2, default=str))
`;
  },
  cli(ctx, p) {
    return cliLines(['aws transcribe get-transcription-job', `--transcription-job-name ${shArg(p.jobName)}`, ...cliCommon(ctx)]);
  },
};

const listJobs = {
  id: 'ListTranscriptionJobs',
  title: 'ListTranscriptionJobs',
  api: 'ListTranscriptionJobs',
  summary: 'List your transcription jobs, newest first, optionally by status.',
  cost: FREE,
  iam: 'transcribe:ListTranscriptionJobs',
  docs: `${API_DOCS}/API_ListTranscriptionJobs.html`,
  cliDocs: `${CLI_DOCS}/list-transcription-jobs.html`,
  concepts: [
    'Returns `TranscriptionJobSummaries` with the name, status, language and timestamps of each job.',
    'Jobs are regional, so the list only shows the region in your `.env`.',
    'Results are paginated with `NextToken`; `MaxResults` sets the page size.',
  ],
  tryThis: ['Filter by `FAILED` to find jobs that need attention.', 'An empty list is normal until you have started a job.'],
  fields: () => [
    { name: 'jobStatus', label: 'Status', type: 'select', options: ['', 'QUEUED', 'IN_PROGRESS', 'FAILED', 'COMPLETED'].map((v) => ({ value: v, label: v || 'Any' })), default: '' },
    { name: 'maxResults', label: 'Max results', type: 'number', min: 1, max: 100, step: 1, default: 20 },
  ],
  python(ctx, p) {
    return `${pySession(ctx, { client: { var: 'transcribe', service: 'transcribe' } })}
response = transcribe.list_transcription_jobs(${p.jobStatus ? `\n    Status=${JSON.stringify(p.jobStatus)},` : ''}
    MaxResults=${p.maxResults},
)

print(json.dumps({"TranscriptionJobSummaries": response["TranscriptionJobSummaries"]}, indent=2, default=str))
`;
  },
  cli(ctx, p) {
    return cliLines([
      'aws transcribe list-transcription-jobs',
      ...(p.jobStatus ? [`--status ${shArg(p.jobStatus)}`] : []),
      `--max-results ${p.maxResults}`,
      ...cliCommon(ctx),
    ]);
  },
};

export default {
  id: 'transcribe',
  name: 'Amazon Transcribe',
  short: 'Transcribe',
  description: 'Speech to text: start a transcription job for audio in S3, then read the result.',
  docs: 'https://docs.aws.amazon.com/transcribe/latest/dg/what-is.html',
  operations: [upload, startJob, getJob, listJobs],
};
