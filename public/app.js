/* AWS Learning Studio - front end (plain ES modules, no build step).
 *
 * Pages are hash routes:  #/                      home
 *                         #/<service>             a service page
 *                         #/<service>/<operation> the same page with that call selected
 *                         #/guides/<topic>        interactive certification guide
 *
 * A service page is ONE screen: switches choose which API call to make (for Bedrock:
 * API x Response -> Converse / ConverseStream / InvokeModel / InvokeModelWithResponseStream),
 * the parameters are shared, the output is the focus, and the code is shown on demand.
 *
 * Each service page has a "session" (parameters, edited code, last run). It lives in memory
 * and in localStorage, so it survives navigation and reloads until the user presses Reset.
 */

const $ = (sel, root = document) => root.querySelector(sel);

/** Tiny DOM builder. Text is always set via text nodes (never innerHTML). */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'hidden', 'textContent', 'open'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Render `backticked` snippets inside a sentence as <code>. */
function rich(text) {
  return text.split(/(`[^`]+`)/g).map((part) => (part.startsWith('`') ? h('code', {}, part.slice(1, -1)) : part));
}

/* -------------------------------------------------------------------------- */
/* State                                                                       */
/* -------------------------------------------------------------------------- */

const state = {
  token: '',
  config: null,
  services: [],
  status: null, // result of /api/status
  checking: false,
  loadedModels: [], // text models this account can use (from the AWS API)
  modelsStatus: 'idle', // idle | loading | loaded | error
  modelsError: '',
  modelsKey: '',
  svc: null, // current page's service (null on Home)
  session: null,
};

const sessions = new Map(); // service id -> session
let ui = {}; // references to the DOM of the page currently shown

const store = {
  get: (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(`studio.${k}`)) ?? d;
    } catch {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(`studio.${k}`, JSON.stringify(v));
    } catch {
      /* storage full or disabled: the in-memory session still works */
    }
  },
  remove: (k) => localStorage.removeItem(`studio.${k}`),
};

/* -------------------------------------------------------------------------- */
/* Prices: services give USD text ("$0.00125 per image"); show it in INR or USD */
/* -------------------------------------------------------------------------- */

const DEFAULT_RATE = 92;
const money = { currency: store.get('currency', 'INR') === 'USD' ? 'USD' : 'INR', rate: Number(store.get('rate', DEFAULT_RATE)) > 0 ? Number(store.get('rate', DEFAULT_RATE)) : DEFAULT_RATE };

function formatInr(usd) {
  const v = usd * money.rate;
  const opts = v >= 100 ? { maximumFractionDigits: 0 } : v >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 3 };
  return `₹${v.toLocaleString('en-IN', opts)}`;
}

/** Replace every `$1.25` in a text with its rupee amount (USD mode leaves the text alone). */
const localizeMoney = (text) => (money.currency === 'INR' ? text.replace(/\$(\d[\d,]*(?:\.\d+)?)/g, (_, n) => formatInr(parseFloat(n.replace(/,/g, '')))) : text);

const costFootnote = () =>
  money.currency === 'INR'
    ? `Converted from USD list prices at ₹${money.rate} per US$1 (change the rate in the top bar). List prices are for Asia Pacific (Mumbai, ap-south-1) from the AWS Price List. Free tier, taxes and discounts are not included.`
    : 'List price for Asia Pacific (Mumbai, ap-south-1), in USD, from the AWS Price List. Free tier, taxes and discounts are not included.';

function paintCost(el) {
  el.textContent = `≈ ${localizeMoney(el.dataset.short)}`;
  el.title = `${el.dataset.note ? `${localizeMoney(el.dataset.note)}\n\n` : ''}${costFootnote()}`;
}
const costChip = (c) => {
  const el = h('span', { class: 'cost', 'data-short': c.short, 'data-note': c.note ?? '' });
  paintCost(el);
  return el;
};
const refreshCosts = () => document.querySelectorAll('.cost').forEach(paintCost);

/* -------------------------------------------------------------------------- */
/* API                                                                         */
/* -------------------------------------------------------------------------- */

async function refreshToken() {
  const r = await fetch('/api/bootstrap');
  state.token = (await r.json()).token;
}

/** fetch() with the session token; transparently recovers when the dev server restarted. */
async function api(path, { method = 'GET', body, signal } = {}, retry = true) {
  const res = await fetch(path, {
    method,
    signal,
    headers: { 'content-type': 'application/json', 'x-studio-token': state.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 403 && retry) {
    await refreshToken();
    return api(path, { method, body, signal }, false);
  }
  return res;
}

/* -------------------------------------------------------------------------- */
/* Boot and routing                                                            */
/* -------------------------------------------------------------------------- */

async function boot() {
  setupThemeToggle();
  const data = await (await fetch('/api/bootstrap')).json();
  state.token = data.token;
  state.config = data.config;
  state.services = data.services;
  renderPills();
  if (data.dev) connectLiveReload(data.bootId);
  window.addEventListener('hashchange', route);
  if (!location.hash || location.hash === '#') {
    if (store.get('lastService', '') === 'guides') {
      history.replaceState(null, '', '#/guides');
    } else {
      const last = store.get('lastService', '');
      const svc = state.services.find((s) => s.id === last) ?? state.services[0];
      if (svc) history.replaceState(null, '', `#/${svc.id}`);
    }
  }
  route();
  checkStatus();
  setInterval(() => ui.session?.running && renderStatus(ui.session), 200);
}

function setupThemeToggle() {
  const toggle = $('#theme-toggle');
  if (!toggle) return;
  let saved = null;
  try {
    saved = localStorage.getItem('aip-c01-app-theme');
  } catch { /* use the system theme when storage is unavailable */ }
  const initial = saved === 'dark' || saved === 'light'
    ? saved
    : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const applyTheme = (theme) => {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    toggle.textContent = next === 'dark' ? 'Light theme' : 'Dark theme';
    toggle.setAttribute('aria-label', `Switch to ${next === 'dark' ? 'light' : 'dark'} theme`);
    const frame = document.querySelector('.guide-frame');
    const guideBody = frame?.contentDocument?.body;
    if (guideBody) {
      guideBody.dataset.theme = next;
      guideBody.dataset.embedded = 'true';
    }
  };
  applyTheme(initial);
  toggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('aip-c01-app-theme', next); } catch { /* theme still changes for this session */ }
    applyTheme(next);
  });
  window.addEventListener('storage', (event) => {
    if (event.key === 'aip-c01-app-theme') applyTheme(event.newValue || 'light');
  });
}

/** Dev mode only: reload when the server says files changed or the server restarted. */
function connectLiveReload(bootId) {
  if (typeof EventSource === 'undefined') return;
  const es = new EventSource('/api/dev/reload');
  es.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'reload' || (msg.type === 'hello' && msg.bootId !== bootId)) location.reload();
  };
}

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent).filter(Boolean);
  if (parts[0] === 'guides') {
    state.svc = null;
    state.session = null;
    ui = {};
    const guide = visualGuides.find((item) => item.id === parts[1])
      ?? visualGuides.find((item) => item.id === store.get('lastGuide', ''))
      ?? visualGuides[0];
    if (parts[1] !== guide.id) history.replaceState(null, '', `#/guides/${guide.id}`);
    store.set('lastGuide', guide.id);
    store.set('lastService', 'guides');
    renderSidebar();
    renderVisualGuides(guide, parts[2]);
    return;
  }
  if (parts[0] === 'projects') {
    state.svc = null;
    state.session = null;
    ui = {};
    renderSidebar();
    renderProjects(parts[1] === 'agentcore' ? 'agentcore' : 'rag');
    return;
  }
  const svc = state.services.find((s) => s.id === parts[0]) ?? null;
  state.svc = svc;
  ui = {};
  if (!svc) {
    state.session = null;
    renderSidebar();
    renderHome();
    return;
  }
  const s = getSession(svc);
  const wanted = svc.operations.find((o) => o.id === parts[1]);
  if (wanted) selectOp(s, wanted);
  if (parts[1] !== s.op.id) history.replaceState(null, '', `#/${svc.id}/${s.op.id}`);
  store.set('lastService', svc.id);
  state.session = s;
  renderSidebar();
  renderServicePage();
}

async function checkStatus() {
  state.checking = true;
  renderPills();
  try {
    state.status = await (await api('/api/status')).json();
  } catch {
    state.status = null;
  }
  state.checking = false;
  renderPills();
  renderBanner();
}

/* -------------------------------------------------------------------------- */
/* Top bar, banner, sidebar, home                                              */
/* -------------------------------------------------------------------------- */

function pill(label, value, cls = '', title = '') {
  return h('span', { class: `pill ${cls}`, title }, h('i', { class: 'dot' }), h('b', {}, label), value);
}

function renderPills() {
  const { config, status, checking } = state;
  const box = $('#pills');
  box.replaceChildren();
  if (!config) return;
  box.append(
    pill('profile', config.profile ?? 'default chain', config.profile ? 'ok' : 'warn', config.hasEnvFile ? '' : 'No .env file found: copy .env.example to .env'),
    pill('region', config.region, 'ok'),
  );
  if (checking || !status) {
    box.append(pill('checking', '…', 'checking'));
    return;
  }
  const id = status.identity;
  box.append(
    id.ok
      ? pill('account', `${id.account} · ${id.arn.split('/').slice(-2).join('/')}`, 'ok', id.arn)
      : pill('credentials', 'not working', 'bad', id.error),
    status.aws.ok ? pill('aws cli', status.aws.version, 'ok') : pill('aws cli', 'missing', 'bad', status.aws.error),
    status.python.ok
      ? pill('python', `${status.python.version}${status.python.boto3 ? ` · boto3 ${status.python.boto3}` : ' · no boto3'}`, status.python.boto3 ? 'ok' : 'warn', status.python.error ?? '')
      : pill('python', 'missing', 'bad', status.python.error),
  );
}

function renderBanner() {
  const banner = $('#banner');
  const s = state.status;
  const problems = [];
  if (s) {
    const profile = state.config.profile;
    if (!s.identity.ok) {
      const expired = /sso|expired|token/i.test(s.identity.error);
      problems.push(
        h('li', {}, 'AWS credentials failed: ', h('code', {}, s.identity.error.split('\n').pop()),
          expired && profile ? [' Try ', h('code', {}, `aws sso login --profile ${profile}`)] : ' Check AWS_PROFILE in .env against ',
          !expired || !profile ? h('code', {}, 'aws configure list-profiles') : null),
      );
    }
    if (!s.aws.ok) problems.push(h('li', {}, s.aws.error));
    if (!s.python.ok) problems.push(h('li', {}, `${s.python.error} (The CLI examples still work.)`));
    else if (!s.python.boto3) problems.push(h('li', {}, 'boto3 is missing for ', h('code', {}, s.python.display), ': run ', h('code', {}, 'npm run setup:python'), '.'));
  }
  banner.hidden = !problems.length;
  banner.replaceChildren(...(problems.length ? [h('strong', {}, 'Setup needed'), h('ul', {}, problems)] : []));
}

function renderSidebar() {
  const link = (href, label, active) =>
    h('a', { class: `op-btn${active ? ' active' : ''}`, href, 'aria-current': active ? 'page' : null }, h('span', {}, label));
  $('#sidebar').replaceChildren(
    h('nav', { 'aria-label': 'Pages' },
      h('div', { class: 'svc-title' }, 'Studio'),
      link('#/', 'Home', !state.svc && !location.hash.startsWith('#/projects') && !location.hash.startsWith('#/guides')),
      link('#/projects/rag', 'AgentCore & RAG projects', location.hash.startsWith('#/projects')),
      link('#/guides', 'Visual Guides', location.hash.startsWith('#/guides')),
      h('div', { class: 'svc-title' }, 'Services'),
      state.services.map((svc) => link(`#/${svc.id}`, svc.short, state.svc === svc)),
    ),
    h('p', { class: 'sidebar-note' }, 'More services plug in from ', h('code', {}, 'server/services/'), '.'),
  );
}

const visualGuides = [
  { id: 'search-strategies', label: 'Search strategies' },
  { id: 'embedding-dimensions', label: 'Embedding dimensions & storage' },
  { id: 'opensearch-indexing-and-tuning', label: 'OpenSearch indexing and tuning' },
  { id: 'opensearch-neural-search', label: 'OpenSearch ML connectors & neural search' },
  { id: 'step-functions', label: 'AWS Step Functions' },
  { id: 'api-gateway', label: 'Amazon API Gateway' },

  { id: 'chunking-strategies', label: 'Chunking strategies' },
  { id: 'inference-parameters', label: 'Inference parameters' },
  { id: 'converse-vs-invoke', label: 'Converse vs InvokeModel' },
  { id: 'iam-policies-and-scp', label: 'IAM & SCP' },
  { id: 'bedrock-guardrails', label: 'Bedrock Guardrails' },
  { id: 'nova-models', label: 'Amazon Nova & Titan' },
  { id: 'cognito-vs-identity-center', label: 'Cognito vs Identity Center' },
  { id: 'knowledge-bases-and-rag', label: 'Knowledge Bases & RAG' },
  { id: 'evaluation-and-observability', label: 'Evaluation & observability' },
  { id: 'inference-delivery-and-capacity', label: 'Inference delivery & capacity' },
  { id: 'llm-caching', label: 'LLM caching' },
  { id: 's3-event-notifications', label: 'S3 event notifications' },
  { id: 'api-networking-and-workflows', label: 'API, networking & workflows' },
  { id: 'document-processing-and-ingestion', label: 'Document processing' },
  { id: 'model-hosting-and-release', label: 'Model hosting & release' },
  { id: 'foundation-model-customization', label: 'Foundation model customization' },
  { id: 'sagemaker-inference-optimization', label: 'SageMaker inference optimization' },
  { id: 'agentcore-and-tool-integration', label: 'AgentCore & tools' },
];

const guideGroups = [
  ['Search & RAG', ['search-strategies', 'embedding-dimensions', 'opensearch-indexing-and-tuning', 'opensearch-neural-search', 'knowledge-bases-and-rag', 'chunking-strategies', 'document-processing-and-ingestion']],
  ['APIs & workflows', ['api-gateway', 'step-functions', 'api-networking-and-workflows', 's3-event-notifications', 'converse-vs-invoke', 'agentcore-and-tool-integration']],
  ['Models & inference', ['nova-models', 'inference-parameters', 'inference-delivery-and-capacity', 'llm-caching', 'model-hosting-and-release', 'foundation-model-customization', 'sagemaker-inference-optimization']],
  ['Security & identity', ['iam-policies-and-scp', 'cognito-vs-identity-center', 'bedrock-guardrails']],
  ['Evaluation', ['evaluation-and-observability']],
];

function renderVisualGuides(guide, section) {
  const url = `/visual-guides/aip-c01/${guide.id}.html`;
  const frame = h('iframe', { class: 'guide-frame', src: section ? `${url}#${encodeURIComponent(section)}` : url, title: guide.label });
  const main = $('#main');
  let observer;
  frame.addEventListener('load', () => {
    observer?.disconnect();
    const doc = frame.contentDocument;
    const content = doc?.querySelector('main');
    if (!content) return;
    doc.body.dataset.theme = document.documentElement.dataset.theme || 'light';
    doc.body.dataset.embedded = 'true';
    const embeddedNav = content.querySelector(':scope > nav');
    if (embeddedNav) embeddedNav.hidden = true;
    for (const link of content.querySelectorAll('a[href]')) {
      if (link.dataset.studioRoute) link.href = `/#/${link.dataset.studioRoute}`;
      if (link.origin !== location.origin) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        continue;
      }
      const linkedGuide = visualGuides.find((item) =>
        link.pathname === `/visual-guides/aip-c01/${item.id}.html`);
      if (!linkedGuide) continue;
      const route = `/#/guides/${linkedGuide.id}${link.hash ? '/' + link.hash.slice(1) : ''}`;
      link.href = route;
      link.target = '_top';
    }
    const resize = () => {
      if (!frame.isConnected) { observer?.disconnect(); return; }
      frame.style.height = `${Math.ceil(content.getBoundingClientRect().bottom + doc.defaultView.scrollY)}px`;
    };
    observer = new ResizeObserver(resize);
    observer.observe(content);
    resize();
    const destination = section && doc.getElementById(section);
    if (destination) {
      main.scrollTop += frame.getBoundingClientRect().top - main.getBoundingClientRect().top
        + destination.getBoundingClientRect().top;
    }
  });
  const search = h('input', { type: 'search', placeholder: 'Search guides…', 'aria-label': 'Search visual guides' });
  const picker = h('details', { class: 'guide-picker' },
    h('summary', {}, 'Browse guides'), search);
  const groups = guideGroups.map(([label, ids]) => {
    const links = ids.map(id => visualGuides.find(item => item.id === id)).filter(Boolean).map(item =>
      h('a', { class: `guide-choice${item === guide ? ' active' : ''}`, href: `#/guides/${item.id}`, 'aria-current': item === guide ? 'page' : null }, item.label));
    const group = h('div', { class: 'guide-group' }, h('strong', {}, label), links);
    picker.append(group);
    return { group, links };
  });
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    for (const { group, links } of groups) {
      for (const link of links) link.hidden = !link.textContent.toLowerCase().includes(query);
      group.hidden = links.every(link => link.hidden);
    }
  });
  const currentGroup = guideGroups.find(([, ids]) => ids.includes(guide.id));
  const related = (currentGroup?.[1] ?? []).map(id => visualGuides.find(item => item.id === id)).filter(Boolean);
  main.replaceChildren(
    h('div', { class: 'svc-head' }, h('h1', {}, 'Visual Guides'),
      h('p', {}, 'Interactive comparisons for AWS Certified Generative AI Developer – Professional (AIP-C01).')),
    h('div', { class: 'guide-toolbar' }, picker,
      h('nav', { class: 'op-tabs guide-tabs', 'aria-label': 'Related visual guides' }, related.map((item) =>
        h('a', { class: `op-tab${guide === item ? ' active' : ''}`, href: `#/guides/${item.id}`, 'aria-current': guide === item ? 'page' : null }, item.label))),
      h('a', { class: 'guide-open', href: section ? `${url}#${encodeURIComponent(section)}` : url, target: '_blank', rel: 'noopener noreferrer' }, 'Open standalone ↗')),
    frame,
  );
  main.scrollTop = 0;
}

function renderProjects(tab) {
  const step = (text) => h('li', {}, rich(text));
  const code = (text) => h('pre', { class: 'console' }, text);
  const rag = [
    h('h2', {}, 'PDF RAG ingestion'),
    h('p', {}, 'PDF in S3 → Lambda → Titan v2 embeddings → S3 Vectors. The AgentCore agent searches the same vector index to answer questions.'),
    h('ol', {},
      step('From the `rag` directory, run `python ingestion/embed/build.py` to create the Lambda zip.'),
      step('Create a Python 3.13 Lambda with handler `lambda_function.lambda_handler`; upload `ingestion/embed/dist/embed.zip`.'),
      step('Set memory to 1024 MB and timeout to 5 minutes. Set `VECTOR_BUCKET` and `VECTOR_INDEX` to your vector bucket and index.'),
      step('Edit bucket names in `ingestion/embed/iam-policy.json` as needed and add it to the execution role.'),
      step('Invoke with an S3 bucket and PDF key, or configure an S3 object-created trigger for `.pdf` files.'),
    ),
    code('{ "bucket": "your-pdf-bucket", "key": "path/document.pdf" }'),
    h('p', {}, 'The vector bucket must exist. Let the Lambda create the index so chunk text is configured as non-filterable metadata. Use the same bucket and index in the agent configuration.'),
    h('h3', {}, 'Chunking and limits'),
    h('p', {}, rich('Set `CHUNK_STRATEGY` to `fixed` (default), `hierarchical`, or `semantic`. Semantic chunking makes extra embedding calls; `SEMANTIC_SIMILARITY` defaults to 0.7. Use a separate index for each strategy.')),
    h('p', {}, 'Only text PDFs are supported; scanned PDFs need OCR. Re-ingestion can leave old chunks behind, so use a new index when a document shrinks or a strategy changes.'),
  ];
  const agent = [
    h('h2', {}, 'AgentCore runtime'),
    h('p', {}, rich('The Strands agent in `rag/app/agent` searches S3 Vectors and returns an answer. Configure `VECTOR_BUCKET`, `VECTOR_INDEX`, and optionally `BEDROCK_MODEL_ID` in `rag/agentcore/agentcore.json`.')),
    h('ol', {},
      step('Install Node.js 20.12+ and a recent `uv`. Configure AWS credentials and a region.'),
      step('Edit bucket names in `app/agent/iam-policy.json` if needed, and ensure the agent uses the same vector bucket and index as ingestion.'),
      step('From the repository root, install the AgentCore CLI and change to the `rag` directory.'),
      step('Run locally with `agentcore dev`, or deploy with `agentcore deploy` and invoke the runtime.'),
    ),
    code('npm install -g @aws/agentcore\ncd rag\nagentcore dev\n# Or deploy and invoke:\nagentcore deploy\nagentcore invoke --runtime agent --payload \'{"prompt": "How do I protect against prompt injection?"}\''),
    h('p', {}, 'Deployment creates AWS resources and may incur charges. Callers need AWS credentials for the AWS_IAM authorizer. Each question is independent, and citations use PDF page positions.'),
  ];
  $('#main').replaceChildren(
    h('div', { class: 'svc-head' }, h('h1', {}, 'AgentCore & RAG projects'), h('p', {}, 'Setup and run instructions for the PDF RAG project.')),
    h('nav', { class: 'op-tabs', 'aria-label': 'Project instructions' },
      ['rag', 'agentcore'].map((id) => h('a', { class: `op-tab${tab === id ? ' active' : ''}`, href: `#/projects/${id}`, 'aria-current': tab === id ? 'page' : null }, id === 'rag' ? 'RAG ingestion' : 'AgentCore runtime')),
    ),
    h('section', { class: 'card card-b project-instructions' }, tab === 'rag' ? rag : agent),
  );
  $('#main').scrollTop = 0;
}

function renderHome() {
  $('#main').replaceChildren(
    h('div', { class: 'svc-head' },
      h('h1', {}, 'AWS Learning Studio'),
      h('p', {}, 'Learn AWS services by running real calls with your own AWS CLI credentials. Pick a service, tweak the parameters, run it, and read the result right here. The Python (boto3) and AWS CLI code is one click away when you want it.'),
    ),
    h('div', { class: 'home-grid' },
      h('a', { class: 'card home-card', href: '#/guides' },
        h('strong', {}, 'Visual Guides'),
        h('p', { class: 'muted' }, 'Explore interactive AIP-C01 comparisons, examples and exam practice.'),
        h('span', { class: 'open-link' }, 'Open →')),
      state.services.map((svc) =>
        h('a', { class: 'card home-card', href: `#/${svc.id}` },
          h('strong', {}, svc.name),
          h('p', { class: 'muted' }, svc.description),
          h('div', { class: 'chips' }, (svc.tabs ?? svc.operations.map((op) => ({ label: op.title }))).map((x) => h('span', { class: 'chip' }, x.label))),
          h('span', { class: 'open-link' }, 'Open →'),
        ),
      ),
    ),
  );
  $('#main').scrollTop = 0;
}

/* -------------------------------------------------------------------------- */
/* Variants (the switches that pick which operation a page runs)               */
/* -------------------------------------------------------------------------- */

/** Operations on a tab (or all of them when the service has no tabs). */
const opsOfTab = (svc, tabId) => svc.operations.filter((o) => (o.tab ?? null) === (tabId ?? null));

/** Switches shown for a tab. With none declared, several operations get one switch; a single operation gets none. */
function dimsOf(svc, tabId) {
  const variants = svc.tabs?.find((x) => x.id === tabId)?.variants ?? svc.variants;
  if (variants?.length) return variants;
  const ops = opsOfTab(svc, tabId);
  return ops.length > 1 ? [{ id: 'op', label: 'Operation', options: ops.map((o) => ({ id: o.id, label: opLabel(o), hint: o.summary })) }] : [];
}
const variantOf = (op) => op.variant ?? { op: op.id };
const opLabel = (op) => op.label ?? op.title;

function selectOp(s, op) {
  s.op = op;
  s.tab = op.tab ?? null;
  s.sel = { ...variantOf(op) };
  (s.lastOp ??= {})[s.tab ?? ''] = op.id;
}

/** Change one switch; the operation is whichever one matches all current selections. */
function pickVariant(s, dimId, optionId) {
  const want = { ...s.sel, [dimId]: optionId };
  const pool = opsOfTab(s.svc, s.tab);
  const op =
    pool.find((o) => Object.entries(want).every(([k, v]) => variantOf(o)[k] === v)) ??
    pool.find((o) => variantOf(o)[dimId] === optionId);
  if (!op || op === s.op) return;
  selectOp(s, op);
  history.replaceState(null, '', `#/${s.svc.id}/${op.id}`);
  renderOpContent(s);
  saveSession(s);
}

/** Python/CLI choice, falling back to Python when the selected call has no CLI form. */
const effMode = (s) => (s.mode === 'cli' && s.op.cliSupported ? 'cli' : 'python');
const codeKey = (s, mode = effMode(s)) => `${s.op.id}/${mode}`;
const getCode = (s) => s.code[codeKey(s)] ?? '';
const isEdited = (s) => !!s.edited[codeKey(s)];

/* -------------------------------------------------------------------------- */
/* Session (per service page: params, edited code, last run)                   */
/* -------------------------------------------------------------------------- */

function defaultParams(svc) {
  const p = {};
  for (const op of svc.operations) {
    for (const f of op.fields) if (!(f.name in p)) p[f.name] = f.default;
  }
  return p;
}

function getSession(svc) {
  let s = sessions.get(svc.id);
  if (s) return s;
  s = {
    svc,
    params: defaultParams(svc),
    modelCustom: false, // only keep a saved model if the user chose one (so .env changes still apply)
    code: {}, // `${opId}/${mode}` -> text
    edited: {}, // `${opId}/${mode}` -> true when hand-edited
    mode: 'python',
    showCode: false,
    aboutOpen: false,
    out: null, // last run
    running: false,
    ac: null,
    genSeq: 0,
  };
  selectOp(s, svc.operations[0]);
  const saved = store.get(`page.${svc.id}`, null);
  if (saved) {
    for (const [k, v] of Object.entries(saved.params ?? {})) {
      if (k in s.params && k !== 'modelId') s.params[k] = v;
    }
    if (saved.modelCustom && saved.params?.modelId) {
      s.modelCustom = true;
      s.params.modelId = saved.params.modelId;
    }
    s.lastOp = { ...(saved.lastOp ?? {}) };
    const op = svc.operations.find((o) => o.id === saved.opId);
    if (op) selectOp(s, op);
    for (const [k, v] of Object.entries(saved.code ?? {})) {
      s.code[k] = v;
      s.edited[k] = true;
    }
    s.mode = saved.mode === 'cli' ? 'cli' : 'python';
    s.showCode = !!saved.showCode;
    s.aboutOpen = !!saved.aboutOpen;
    if (saved.out?.segments) {
      s.out = saved.out;
      s.out.stdout = s.out.segments.filter((x) => x.k === 'stdout').map((x) => x.t).join('');
      s.out.stderr = s.out.segments.filter((x) => x.k === 'stderr').map((x) => x.t).join('');
      s.out.exit ??= { code: null, interrupted: true };
    }
  }
  sessions.set(svc.id, s);
  return s;
}

const MAX_SAVED_CHARS = 200_000;

function saveSession(s) {
  clearTimeout(s.saveTimer);
  s.saveTimer = setTimeout(() => {
    let out = null;
    if (s.out && !s.running) {
      let budget = MAX_SAVED_CHARS;
      const segments = [];
      for (const seg of s.out.segments) {
        if (budget <= 0) break;
        segments.push({ k: seg.k, t: seg.t.slice(0, budget) });
        budget -= seg.t.length;
      }
      out = {
        kind: s.out.kind,
        opId: s.out.opId,
        opTitle: s.out.opTitle,
        iam: s.out.iam,
        command: s.out.command,
        sourceText: s.out.sourceText,
        segments,
        files: s.out.files.slice(0, 5).map((f) => ({ ...f, content: f.content.slice(0, 100_000) })),
        exit: s.out.exit,
        startedAt: s.out.startedAt,
        finishedAt: s.out.finishedAt,
      };
    }
    store.set(`page.${s.svc.id}`, {
      params: s.params,
      modelCustom: s.modelCustom,
      opId: s.op.id,
      lastOp: s.lastOp,
      code: Object.fromEntries(Object.entries(s.code).filter(([k]) => s.edited[k])),
      mode: s.mode,
      showCode: s.showCode,
      aboutOpen: s.aboutOpen,
      out,
    });
  }, 300);
}

/** Reset = default parameters, freshly generated code, and the last output cleared. */
function resetSession(s) {
  s.ac?.abort();
  s.params = defaultParams(s.svc);
  s.modelCustom = false;
  s.code = {};
  s.edited = {};
  s.out = null;
  s.running = false;
  clearTimeout(s.saveTimer);
  store.remove(`page.${s.svc.id}`);
  if (ui.session === s) renderOpContent(s);
}

/* -------------------------------------------------------------------------- */
/* Service page                                                                */
/* -------------------------------------------------------------------------- */

function renderServicePage() {
  const { svc, session: s } = state;
  ui = { session: s };
  ui.content = h('div', {});
  $('#main').replaceChildren(
    h('div', { class: 'svc-head' },
      h('h1', {}, svc.name),
      h('p', {}, svc.description),
      h('div', { class: 'op-links' },
        h('a', { href: svc.docs, target: '_blank', rel: 'noreferrer' }, `${svc.short} guide ↗`),
        svc.id === 'bedrock' ? h('a', { href: '/bedrock-iam-policy.json', target: '_blank', rel: 'noreferrer' }, 'IAM policy (JSON) ↗') : null,
      ),
    ),
    ui.content,
  );
  renderOpContent(s);
  $('#main').scrollTop = 0;
}

/** (Re)build everything under the page heading for the session's current operation. */
function renderOpContent(s) {
  const { op } = s;
  ui = { session: s, content: ui.content };

  /* --- tabs (page sections) and switches (which call within the tab) --- */
  ui.tabBar = s.svc.tabs?.length
    ? h('div', { class: 'op-tabs', role: 'tablist', 'aria-label': `${s.svc.name} sections` },
        s.svc.tabs.map((tab) => {
          const target = s.lastOp?.[tab.id] ?? opsOfTab(s.svc, tab.id)[0]?.id;
          const active = s.tab === tab.id;
          return h('a', { class: `op-tab${active ? ' active' : ''}`, role: 'tab', 'aria-selected': String(active), href: `#/${s.svc.id}/${target}` }, tab.label);
        }),
      )
    : null;
  const dims = dimsOf(s.svc, s.tab);
  ui.switches = h('div', { class: 'switches', hidden: !dims.length },
    dims.map((dim) =>
      h('div', { class: 'switch-group' },
        h('span', { class: 'switch-label' }, dim.label),
        h('div', { class: 'seg', role: 'radiogroup', 'aria-label': dim.label },
          dim.options.map((o) =>
            h('button', {
              class: `seg-btn${s.sel[dim.id] === o.id ? ' active' : ''}`,
              role: 'radio',
              'aria-checked': String(s.sel[dim.id] === o.id),
              title: o.hint ?? '',
              onclick: () => pickVariant(s, dim.id, o.id),
            }, o.label),
          ),
        ),
      ),
    ),
  );
  ui.opInfo = h('div', { class: 'op-info' },
    h('span', { class: 'op-name' }, opLabel(op)),
    op.streaming ? h('span', { class: 'tag' }, 'stream') : null,
    !op.cliSupported ? h('span', { class: 'tag', title: op.cliNote ?? '' }, 'python only') : null,
    h('span', { class: 'muted' }, op.summary),
    op.cost ? costChip(op.cost) : null,
    h('a', { href: op.docs, target: '_blank', rel: 'noreferrer' }, 'API reference ↗'),
    op.cliDocs ? h('a', { href: op.cliDocs, target: '_blank', rel: 'noreferrer' }, 'CLI reference ↗') : null,
  );

  /* --- parameters: prompts on the left, settings on the right --- */
  const left = [];
  const right = [];
  const ranges = h('div', { class: 'pair' });
  for (const f of op.fields) {
    if (f.group === 'prompt') left.push(renderField(f, s));
    else if (f.type === 'range') {
      if (!ranges.parentNode && !ranges.childNodes.length) right.push(ranges);
      ranges.append(renderField(f, s));
    } else right.push(renderField(f, s));
  }
  ui.paramsGrid = left.length
    ? h('div', { class: 'params-grid' }, h('div', { class: 'params-col wide' }, left), h('div', { class: 'params-col' }, right))
    : h('div', { class: 'params-flat' }, right); // e.g. the List tab: a few small filters in a row

  /* --- actions --- */
  ui.runBtn = h('button', { class: 'btn primary', onclick: run, title: 'Ctrl+Enter' }, '▶ Run');
  ui.stopBtn = h('button', { class: 'btn danger', onclick: () => s.ac?.abort(), hidden: true }, '■ Stop');
  ui.pyBtn = h('button', { class: 'seg-btn', role: 'radio', onclick: () => setMode(s, 'python') }, 'Python');
  ui.cliBtn = h('button', { class: 'seg-btn', role: 'radio', onclick: () => setMode(s, 'cli') }, 'AWS CLI');
  ui.editedHint = h('span', { class: 'edited', hidden: true, title: 'Run uses your hand-edited code. Changing a parameter regenerates it.' }, 'runs your edited code');
  ui.codeToggle = h('button', { class: 'btn', onclick: () => toggleCode(s), 'aria-expanded': String(s.showCode) });
  const actions = h('div', { class: 'action-bar' },
    ui.runBtn,
    ui.stopBtn,
    h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Run with' }, ui.pyBtn, ui.cliBtn),
    ui.editedHint,
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn', onclick: () => resetSession(s), title: 'Restore default parameters and code, and clear the last output' }, 'Reset'),
    ui.codeToggle,
  );

  const callCard = h('section', { class: 'card call' },
    h('div', { class: 'call-head' }, ui.switches, ui.opInfo),
    h('div', { class: 'card-b' }, ui.paramsGrid),
    actions,
  );

  /* --- output --- */
  ui.status = h('div', { class: 'status muted' });
  ui.outBody = h('div', {});
  ui.outCard = h('section', { class: 'card out-card', 'aria-live': 'polite' },
    h('div', { class: 'card-h' }, h('h2', {}, 'Output'), ui.status),
    ui.outBody,
  );

  /* --- code (on demand) --- */
  ui.codeArea = h('textarea', {
    class: 'code',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
    'aria-label': 'Code to run (editable)',
    oninput: (e) => {
      s.code[codeKey(s)] = e.target.value;
      s.edited[codeKey(s)] = true;
      updateEditedHint(s);
      saveSession(s);
    },
    onkeydown: onCodeKey,
  });
  ui.codeLabel = h('span', { class: 'muted' });
  ui.codeNote = h('div', { class: 'code-note', hidden: true });
  ui.codeCard = h('section', { class: 'card code-card', hidden: !s.showCode },
    h('div', { class: 'card-h' },
      h('h2', {}, 'Code'),
      ui.codeLabel,
      h('div', { class: 'card-h-actions' },
        h('button', { class: 'btn small', onclick: () => copyCode(s) }, 'Copy'),
        h('button', { class: 'btn small', onclick: () => generateCode(s, { force: true }), title: 'Discard your edits to this code' }, 'Regenerate'),
        h('button', { class: 'btn small', onclick: () => toggleCode(s), 'aria-label': 'Hide code' }, '✕'),
      ),
    ),
    ui.codeNote,
    h('div', { class: 'code-wrap' }, ui.codeArea),
  );
  ui.results = h('div', { class: `results-grid${s.showCode ? ' has-code' : ''}` }, ui.outCard, ui.codeCard);

  /* --- about (collapsed) --- */
  ui.about = h('details', {
    class: 'card learn',
    open: s.aboutOpen,
    ontoggle: (e) => {
      s.aboutOpen = e.target.open;
      saveSession(s);
    },
  },
    h('summary', {}, `About ${opLabel(op)}: how it works and things to try`),
    h('div', { class: 'learn-grid' },
      h('div', {}, h('h3', {}, 'How it works'), h('ul', {}, op.concepts.map((c) => h('li', {}, rich(c))))),
      h('div', {},
        h('h3', {}, 'Try this'),
        h('ul', {}, op.tryThis.map((c) => h('li', {}, rich(c)))),
        h('p', { class: 'iam' }, h('strong', {}, 'IAM permission: '), h('code', {}, op.iam)),
        !op.cliSupported ? h('p', { class: 'iam' }, h('strong', {}, 'AWS CLI: '), rich(op.cliNote ?? 'not available for this call')) : null,
      ),
    ),
  );

  ui.content.replaceChildren(...(ui.tabBar ? [ui.tabBar] : []), callCard, ui.results, ui.about);
  syncModeUi(s);
  syncCodeArea(s);
  renderOutputFull(s);
  generateCode(s); // fill/refresh code that hasn't been hand-edited (edits are kept)
}

/* ---- form fields ---- */

function renderField(f, s) {
  const set = (value) => {
    s.params[f.name] = value;
    if (f.name === 'modelId') s.modelCustom = true;
    scheduleGenerate(s);
  };
  const help = f.help ? h('div', { class: 'help' }, f.help) : null;
  const id = `f-${f.name}`;
  const value = s.params[f.name];

  if (f.type === 'checkbox') {
    return h('div', { class: 'field' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', id, checked: !!value, onchange: (e) => set(e.target.checked) }), f.label),
      help,
    );
  }
  if (f.type === 'range') {
    const out = h('span', { class: 'range-val' }, String(value));
    return h('div', { class: 'field' },
      h('label', { class: 'lbl', for: id }, f.label, out),
      h('input', {
        type: 'range', id, min: f.min, max: f.max, step: f.step, value,
        oninput: (e) => { out.textContent = e.target.value; set(Number(e.target.value)); },
      }),
      help,
    );
  }
  if (f.type === 'textarea') {
    return h('div', { class: 'field' },
      h('label', { class: 'lbl', for: id }, f.label),
      h('textarea', { id, rows: f.rows ?? 3, value, oninput: (e) => set(e.target.value) }),
      help,
    );
  }
  if (f.type === 'select') {
    return h('div', { class: 'field' },
      h('label', { class: 'lbl', for: id }, f.label),
      h('select', { id, onchange: (e) => set(e.target.value) },
        f.options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label))),
      help,
    );
  }
  if (f.type === 'number') {
    return h('div', { class: 'field' },
      h('label', { class: 'lbl', for: id }, f.label),
      h('input', {
        type: 'number', id, min: f.min, max: f.max, step: f.step, value,
        oninput: (e) => set(e.target.value === '' ? f.default : Number(e.target.value)),
      }),
      help,
    );
  }
  if (f.type === 'model') return renderModelField(f, s, value, set, help, id);
  const input = h('input', { type: 'text', id, value, placeholder: f.placeholder ?? '', oninput: (e) => set(e.target.value) });
  const chips = f.samples?.length
    ? h('div', { class: 'samples' },
        h('span', { class: 'muted' }, 'Samples:'),
        f.samples.map((x) => h('button', {
          type: 'button',
          class: 'chip',
          title: x.value,
          onclick: () => {
            input.value = x.value;
            set(x.value);
            input.dispatchEvent(new Event('input')); // lets the file preview follow the chip
          },
        }, x.label)),
      )
    : null;
  const preview = f.preview ? filePreview(f.preview, input) : null;
  return h('div', { class: 'field' },
    h('label', { class: 'lbl', for: id }, f.label),
    input,
    chips,
    preview?.el,
    help,
  );
}

/** Thumbnail (kind "image") or audio player (kind "audio") for the local file named in a text input. */
function filePreview(kind, input) {
  const el = h('div', { class: 'preview', hidden: true });
  let url = null;
  let timer = null;
  let seq = 0;
  const clear = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
    el.replaceChildren();
    el.hidden = true;
  };
  const update = async () => {
    const value = input.value.trim();
    const mine = ++seq;
    clear();
    // s3:// objects and non-media paths have nothing to show locally
    if (!value || /^s3:\/\//i.test(value) || !/\.(png|jpe?g|gif|webp|wav|mp3|m4a|ogg|flac|webm)$/i.test(value)) return;
    try {
      const res = await api(`/api/preview?path=${encodeURIComponent(value)}`);
      if (mine !== seq) return;
      el.hidden = false;
      if (!res.ok) {
        el.append(h('span', { class: 'muted' }, res.status === 404 ? 'No preview: that file was not found.' : 'No preview for this file.'));
        return;
      }
      const blob = await res.blob();
      if (mine !== seq) return;
      url = URL.createObjectURL(blob);
      const name = value.split(/[\\/]/).pop();
      el.append(
        kind === 'audio'
          ? h('audio', { controls: true, preload: 'metadata', src: url, 'aria-label': `Play ${name}` })
          : h('img', { src: url, alt: `Preview of ${name}` }),
        h('span', { class: 'muted' }, `${name} · ${(blob.size / 1024).toFixed(0)} KB`),
      );
    } catch {
      /* the preview is a nicety: ignore network errors */
    }
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(update, 350);
  });
  update();
  return { el, update };
}

/* ---- model picker (searchable combobox) ---- */

// Inference profile IDs are "<region>.<provider>.<model>" (us., eu., apac., in., global., ...);
// foundation model IDs are "<provider>.<model>". The kind tells us which, so use it when known.
const REGION_PREFIX_RE = /^[a-z]{2,6}(?:-gov)?\.(?=[a-z0-9]+\.)/;
const PROVIDER_ALIASES = { moonshot: 'moonshotai' };
function providerOf(id, kind) {
  const parts = id.split('.');
  const key = kind === 'profile' ? parts[1] : kind === 'model' ? parts[0] : id.replace(REGION_PREFIX_RE, '').split('.')[0];
  return PROVIDER_ALIASES[key] ?? (key || 'other');
}
const PROVIDER_NAMES = {
  amazon: 'Amazon', anthropic: 'Anthropic', meta: 'Meta', mistral: 'Mistral AI', cohere: 'Cohere', ai21: 'AI21 Labs',
  deepseek: 'DeepSeek', openai: 'OpenAI', qwen: 'Qwen', google: 'Google', writer: 'Writer', stability: 'Stability AI',
  twelvelabs: 'TwelveLabs', luma: 'Luma AI', moonshotai: 'Moonshot AI', minimax: 'MiniMax', xai: 'xAI', zai: 'Z.ai', nvidia: 'NVIDIA',
};
const providerName = (p) => PROVIDER_NAMES[p] ?? p.charAt(0).toUpperCase() + p.slice(1);
const SPLIT_RE = /[\s._:\-/]+/;

const searchTokens = (q) => q.toLowerCase().split(SPLIT_RE).filter(Boolean);

/** All words must appear (in the id or the name). Word starts and id hits rank higher. */
function scoreModel(m, toks) {
  let score = 0;
  for (const t of toks) {
    const i = m.hay.indexOf(t);
    if (i < 0) return -1;
    score += 10;
    if (i === 0 || SPLIT_RE.test(m.hay[i - 1])) score += 8;
    if (m.id.toLowerCase().includes(t)) score += 2;
  }
  return score - m.id.length * 0.01;
}

/** Typo-tolerant fallback: the typed letters appear in order ("hk45" ~ "haiku-4-5"). */
function subsequenceMatch(m, q) {
  const want = q.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (want.length < 2) return false;
  let i = 0;
  for (const ch of m.hay.replace(/[^a-z0-9]/g, '')) if (ch === want[i] && ++i === want.length) return true;
  return false;
}

/** Text with the searched words wrapped in <mark>. */
function highlight(text, toks) {
  if (!toks.length) return text;
  const low = text.toLowerCase();
  const ranges = [];
  for (const t of toks) {
    let from = 0;
    for (let i; (i = low.indexOf(t, from)) >= 0; from = i + t.length) ranges.push([i, i + t.length]);
  }
  if (!ranges.length) return text;
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [ranges[0]];
  for (const r of ranges.slice(1)) {
    const last = merged[merged.length - 1];
    if (r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push(r);
  }
  const out = [];
  let pos = 0;
  for (const [a, b] of merged) {
    if (a > pos) out.push(text.slice(pos, a));
    out.push(h('mark', {}, text.slice(a, b)));
    pos = b;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

const modelsKey = () => `models.${state.config.profile ?? 'default'}.${state.config.region}`;

/** Load the text models this account can use (cached for a day; `force` bypasses the cache). */
async function loadModels(svcId, { force = false } = {}) {
  const key = modelsKey();
  if (state.modelsKey !== key) Object.assign(state, { modelsKey: key, modelsStatus: 'idle', loadedModels: [], modelsError: '' });
  if (state.modelsStatus === 'loading' || (!force && state.modelsStatus === 'loaded')) return;
  if (!force) {
    const cached = store.get(key, null);
    if (cached && Date.now() - cached.at < 86_400_000) {
      Object.assign(state, { loadedModels: cached.models, modelsStatus: 'loaded', modelsError: '' });
      return;
    }
  }
  state.modelsStatus = 'loading';
  try {
    const r = await api(`/api/models/${svcId}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    state.loadedModels = data.models.map((m) => ({ id: m.id, label: m.label, kind: m.kind }));
    state.modelsStatus = 'loaded';
    state.modelsError = '';
    store.set(key, { at: Date.now(), models: state.loadedModels });
  } catch (e) {
    state.modelsStatus = 'error';
    state.modelsError = e.message;
  }
}

const supportKey = (cap) => `supports.${cap}.${state.config.profile ?? 'default'}.${state.config.region}`;
const supportInfo = (cap) => state.supports?.[supportKey(cap)] ?? { status: 'idle' };

/** Ask the server which models support a capability (it tries each once). Cached for a day. */
async function loadSupport(svcId, cap, { force = false } = {}) {
  const key = supportKey(cap);
  state.supports ??= {};
  const cur = state.supports[key];
  if (cur?.status === 'loading' || (!force && cur?.status === 'done')) return;
  if (!force) {
    const cached = store.get(key, null);
    if (cached && Date.now() - cached.at < 86_400_000) {
      state.supports[key] = { ...cached.info, status: 'done' };
      return;
    }
  }
  state.supports[key] = { status: 'loading' };
  try {
    const r = await api(`/api/models/${svcId}/supports/${cap}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    const info = { models: data.supported, checked: data.checked, unsupported: data.unsupported, errors: data.errors, provider: data.provider };
    state.supports[key] = { ...info, status: 'done' };
    // Only cache a clean result: if some checks failed (throttling...) try again next time.
    if (!data.errors.length) store.set(key, { at: Date.now(), info });
  } catch (e) {
    state.supports[key] = { status: 'error', error: e.message };
  }
}

function renderModelField(f, s, value, set, help, id) {
  // A field can bring its own suggestions (f.presets) and only list one kind (f.only: 'model' = no inference profiles).
  const presets = f.presets ?? s.svc.modelPresets;
  const suggested = new Set(presets.map((m) => m.id));
  const cap = f.supports; // set when only some models work with this call
  const load = (force) => (cap ? loadSupport(s.svc.id, cap, { force }) : loadModels(s.svc.id, { force }));
  const catalog = () => {
    const map = new Map();
    const si = cap ? supportInfo(cap) : null;
    if (!cap || si.status !== 'done') for (const m of presets) map.set(m.id, { id: m.id, label: m.label, kind: 'suggested' });
    if (cap) for (const m of si.models ?? []) map.set(m.id, { ...m, kind: 'verified' });
    else for (const m of state.loadedModels) map.set(m.id, { ...m });
    return [...map.values()].map((m) => ({ ...m, provider: providerOf(m.id, m.kind), hay: `${m.id} ${m.label}`.toLowerCase() }));
  };
  let items = []; // selectable rows currently rendered, in order
  let active = 0;
  let typed = false; // false: show the whole list; true: filter by what the user typed
  let isOpen = false;

  const input = h('input', {
    type: 'text', id, value, role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false',
    'aria-controls': `${id}-list`, spellcheck: 'false', autocomplete: 'off', placeholder: 'Search models, e.g. "claude haiku" or "nova pro"',
  });
  const toggle = h('button', { type: 'button', class: 'combo-toggle', 'aria-label': 'Show all models', tabindex: '-1' }, '▾');
  const status = h('span', { class: 'combo-status' });
  const reload = h('button', { type: 'button', class: 'combo-reload', title: cap ? 'Try each model once with a tiny request to see which support this call' : 'Ask your AWS account which text models it can use in this region' }, cap ? 'Check again' : 'Reload from account');
  const list = h('div', { class: 'combo-list', id: `${id}-list`, role: 'listbox' });
  const pop = h('div', { class: 'combo-pop', hidden: true }, h('div', { class: 'combo-bar' }, status, reload), list,
    h('div', { class: 'combo-foot' }, '↑ ↓ move · Enter select · Esc close · any ID can be typed'));
  const el = h('div', { class: 'field' },
    h('label', { class: 'lbl', for: id }, f.label),
    h('div', { class: 'combo' }, input, toggle, pop),
    help,
  );

  const recents = () => store.get('recentModels', []);
  const rememberRecent = (mid) => store.set('recentModels', [mid, ...recents().filter((x) => x !== mid)].slice(0, 6));

  function row(m, toks) {
    const kindText = { profile: 'inference profile', model: 'foundation model', verified: 'verified ✓' }[m.kind] ?? 'suggested';
    return h('div', {
      id: `${id}-opt-${items.indexOf(m)}`,
      class: `combo-item${m.id === input.value ? ' selected' : ''}`, role: 'option', 'aria-selected': String(m.id === input.value), 'data-id': m.id,
      onmousedown: (e) => e.preventDefault(), // keep focus in the input
      onclick: () => choose(m),
      onmousemove: () => { const i = items.indexOf(m); if (i >= 0 && i !== active) { active = i; paintActive(false); } },
    },
      h('div', { class: 'combo-label' }, highlight(m.label, toks), h('span', { class: 'combo-tag' }, kindText), m.id === input.value ? h('span', { class: 'combo-check' }, '✓ selected') : null),
      h('div', { class: 'combo-id' }, highlight(m.id, toks)),
    );
  }

  function renderList() {
    const q = typed ? input.value : '';
    const toks = searchTokens(q);
    const all = catalog();
    const nodes = [];
    items = [];
    const add = (m) => { items.push(m); nodes.push(row(m, toks)); };
    const head = (text) => nodes.push(h('div', { class: 'combo-head' }, text));

    if (!toks.length) {
      const byId = new Map(all.map((m) => [m.id, m]));
      const used = new Set();
      const recentRows = recents().map((rid) => byId.get(rid) ?? { id: rid, label: rid, kind: 'recent', provider: providerOf(rid, 'recent'), hay: rid.toLowerCase() });
      if (recentRows.length) { head('Recent'); recentRows.forEach((m) => { used.add(m.id); add(m); }); }
      const sug = all.filter((m) => suggested.has(m.id) && !used.has(m.id));
      if (sug.length) { head('Suggested'); sug.forEach((m) => { used.add(m.id); add(m); }); }
      const rest = all.filter((m) => !used.has(m.id));
      const groups = new Map();
      for (const m of rest) (groups.get(m.provider) ?? groups.set(m.provider, []).get(m.provider)).push(m);
      for (const [p, ms] of [...groups].sort((a, b) => providerName(a[0]).localeCompare(providerName(b[0])))) {
        head(`${providerName(p)} (${ms.length})`);
        ms.sort((a, b) => a.id.localeCompare(b.id)).forEach(add);
      }
    } else {
      const scored = all.map((m) => ({ m, sc: scoreModel(m, toks) })).filter((x) => x.sc >= 0).sort((a, b) => b.sc - a.sc);
      scored.forEach((x) => add(x.m));
      if (!scored.length) {
        const close = all.filter((m) => subsequenceMatch(m, q));
        if (close.length) { head('Close matches'); close.slice(0, 20).forEach(add); }
      }
      if (!items.length) {
        nodes.push(h('div', { class: 'combo-empty' }, `No model matches “${q}”. `,
          (cap ? supportInfo(cap).status === 'done' : state.modelsStatus === 'loaded') ? 'Not in the list for your account, but you can still use it as a custom ID.' : 'Using it as a custom ID.'));
      }
    }
    list.replaceChildren(...nodes);
    // Start on the selected model when browsing, otherwise on the best match.
    const sel = items.findIndex((m) => m.id === input.value);
    active = !toks.length && sel >= 0 ? sel : 0;
    paintActive(true);
    paintStatus();
  }

  function paintActive(scroll) {
    const rows = list.querySelectorAll('.combo-item');
    rows.forEach((r, i) => r.classList.toggle('active', i === active));
    if (scroll && rows[active]) rows[active].scrollIntoView?.({ block: 'nearest' });
    if (rows[active]) input.setAttribute('aria-activedescendant', rows[active].id);
    else input.removeAttribute('aria-activedescendant');
  }

  function paintStatus() {
    if (cap) {
      const si = supportInfo(cap);
      status.textContent =
        si.status === 'loading' ? 'Checking which of your models support this (a few seconds)…'
        : si.status === 'error' ? `Couldn’t check (${si.error.split('\n').pop()}). Showing known models.`
        : si.status === 'done' ? `${si.models.length} of ${si.checked} ${si.provider} models in ${state.config.region} support this${si.errors.length ? ` (${si.errors.length} checks failed)` : ''}`
        : 'Known to work: Claude Haiku / Sonnet 4.5. Not every model supports this call.';
      reload.disabled = si.status === 'loading';
      return;
    }
    const n = state.loadedModels.length;
    status.textContent =
      state.modelsStatus === 'loading' ? 'Loading models from your account…'
      : state.modelsStatus === 'error' ? `Couldn’t load your models (${state.modelsError.split('\n').pop()}). Showing suggestions.`
      : state.modelsStatus === 'loaded' ? `${n} models in ${state.config.region}`
      : 'Suggestions';
    reload.disabled = state.modelsStatus === 'loading';
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    pop.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    ui.combo = { el, close };
    renderList();
    const pending = load(false);
    paintStatus();
    pending.then(() => isOpen && ui.session === s && renderList());
    paintStatus();
  }
  function close() {
    isOpen = false;
    pop.hidden = true;
    typed = false;
    input.setAttribute('aria-expanded', 'false');
  }
  function choose(m) {
    input.value = m.id;
    typed = false;
    set(m.id);
    rememberRecent(m.id);
    input.focus(); // (re-opens via the focus handler if focus was elsewhere) ...
    close(); // ... so close afterwards
  }

  input.addEventListener('focus', open);
  input.addEventListener('click', open);
  input.addEventListener('input', () => {
    typed = true;
    set(input.value.trim()); // whatever is typed is the model ID, so custom IDs always work
    if (!isOpen) open();
    else renderList();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) return open();
      if (!items.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      paintActive(true);
    } else if (e.key === 'Enter' && isOpen && items[active]) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close();
    }
  });
  toggle.addEventListener('mousedown', (e) => e.preventDefault());
  toggle.addEventListener('click', () => (isOpen ? close() : (input.focus(), open())));
  reload.addEventListener('mousedown', (e) => e.preventDefault());
  reload.addEventListener('click', async () => {
    if (!cap) state.modelsStatus = 'idle';
    const p = load(true);
    paintStatus();
    await p;
    if (isOpen && ui.session === s) renderList();
  });
  return el;
}

/* ---- code generation and the code panel ---- */

function scheduleGenerate(s) {
  clearTimeout(s.genTimer);
  s.genTimer = setTimeout(() => generateCode(s, { force: true }), 120);
}

/**
 * Ask the server for code for the current operation and parameters. Hand-edited code is kept
 * unless `force` (a parameter changed, so the edits no longer match).
 */
async function generateCode(s, { force = false } = {}) {
  const seq = ++s.genSeq;
  const op = s.op;
  try {
    const r = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ serviceId: s.svc.id, opId: op.id, params: s.params }),
    });
    const out = await r.json();
    if (seq !== s.genSeq || !r.ok) return;
    const next = { python: out.python, cli: out.cli ?? '' };
    for (const m of ['python', 'cli']) {
      const k = `${op.id}/${m}`;
      if (force || !s.edited[k] || s.code[k] == null) {
        s.code[k] = next[m];
        s.edited[k] = false;
      }
    }
    if (ui.session === s) syncCodeArea(s);
    saveSession(s);
  } catch (e) {
    if (ui.session === s && ui.codeArea) ui.codeArea.value = `# Could not generate code: ${e.message}`;
  }
}

function setMode(s, mode) {
  s.mode = mode;
  syncModeUi(s);
  syncCodeArea(s);
  saveSession(s);
}

function toggleCode(s) {
  s.showCode = !s.showCode;
  ui.codeCard.hidden = !s.showCode;
  ui.results.classList.toggle('has-code', s.showCode);
  syncCodeArea(s);
  saveSession(s);
}

function syncModeUi(s) {
  const mode = effMode(s);
  ui.pyBtn.classList.toggle('active', mode === 'python');
  ui.cliBtn.classList.toggle('active', mode === 'cli');
  ui.pyBtn.setAttribute('aria-checked', String(mode === 'python'));
  ui.cliBtn.setAttribute('aria-checked', String(mode === 'cli'));
  ui.cliBtn.disabled = !s.op.cliSupported;
  ui.cliBtn.title = s.op.cliSupported ? 'Run the AWS CLI command' : (s.op.cliNote ?? 'Not available for this call').replace(/`/g, '');
}

function syncCodeArea(s) {
  if (ui.session !== s) return;
  const mode = effMode(s);
  ui.codeToggle.textContent = s.showCode ? 'Hide code' : '</> Show code';
  ui.codeToggle.setAttribute('aria-expanded', String(s.showCode));
  ui.codeLabel.textContent = `${opLabel(s.op)} · ${mode === 'cli' ? 'AWS CLI' : 'Python (boto3)'}`;
  ui.codeNote.hidden = s.op.cliSupported;
  if (!s.op.cliSupported) ui.codeNote.replaceChildren(rich(`Python only: ${s.op.cliNote ?? 'no AWS CLI form for this call.'}`));
  if (s.showCode) {
    const text = getCode(s);
    ui.codeArea.value = text;
    ui.codeArea.rows = Math.min(30, Math.max(12, text.split('\n').length + 1));
  }
  updateEditedHint(s);
  updateRunControls(s);
}

function updateEditedHint(s) {
  ui.editedHint.hidden = !isEdited(s);
}

function updateRunControls(s) {
  if (ui.session !== s) return;
  ui.runBtn.disabled = s.running;
  ui.stopBtn.hidden = !s.running;
}

function onCodeKey(e) {
  if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault();
    const ta = e.target;
    ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input'));
  }
}

async function copyCode(s) {
  try {
    await navigator.clipboard.writeText(getCode(s));
    flashStatus(s, 'Copied to clipboard');
  } catch {
    flashStatus(s, 'Copy failed: select the code and copy manually');
  }
}

function flashStatus(s, text) {
  if (s.running || ui.session !== s) return;
  ui.status.replaceChildren(text);
  setTimeout(() => !s.running && ui.session === s && renderStatus(s), 1500);
}

/* -------------------------------------------------------------------------- */
/* Output (rendered from s.out so it can be replayed when you come back)      */
/* -------------------------------------------------------------------------- */

function newOut(kind, op) {
  return {
    kind, opId: op.id, opTitle: opLabel(op), iam: op.iam,
    command: '', segments: [], stdout: '', stderr: '', files: [], exit: null, startedAt: Date.now(), finishedAt: null,
  };
}

const placeholder = (text) => h('span', { class: 'empty' }, text);

/** Rebuild the whole output area from the session's retained run. */
function renderOutputFull(s) {
  const out = s.out;
  ui.cmdline = h('div', { class: 'cmdline', hidden: !out?.command }, out?.command ? `$ ${out.command}` : '');
  ui.answerSlot = h('div', {});
  ui.hintsSlot = h('div', {});
  ui.filesSlot = h('div', {});
  ui.console = h('pre', { class: 'console', tabindex: '0', 'aria-label': 'Console output' });
  ui.lastKind = null;
  ui.lastNode = null;
  if (!out) ui.console.append(placeholder('Choose a call, set the parameters and press Run (Ctrl+Enter). The result stays here until you press Reset.'));
  else if (!out.segments.length) ui.console.append(placeholder(s.running ? 'Waiting for output…' : '(no output)'));
  else for (const seg of out.segments) appendConsole(seg.k, seg.t, true);
  ui.outBody.replaceChildren(
    ui.cmdline,
    ui.answerSlot,
    ui.hintsSlot,
    h('div', { class: 'console-wrap' }, h('p', { class: 'console-label' }, 'Console'), ui.console),
    ui.filesSlot,
  );
  if (out && !s.running) renderResults(s);
  renderStatus(s);
  updateRunControls(s);
}

function appendConsole(kind, text, replaying = false) {
  if (!replaying && ui.lastKind === null) ui.console.replaceChildren();
  const stick = ui.console.scrollHeight - ui.console.scrollTop - ui.console.clientHeight < 40;
  if (ui.lastKind === kind) {
    ui.lastNode.data += text;
  } else {
    const node = document.createTextNode(text);
    ui.console.append(kind === 'stderr' ? h('span', { class: 'err' }, node) : node);
    ui.lastKind = kind;
    ui.lastNode = node;
  }
  if (stick && !replaying) ui.console.scrollTop = ui.console.scrollHeight;
}

/** Add streamed text to the run; paint it only if that run is what's on screen. */
function appendLive(s, out, kind, text) {
  out[kind] += text;
  const last = out.segments[out.segments.length - 1];
  if (last?.k === kind) last.t += text;
  else out.segments.push({ k: kind, t: text });
  if (ui.session === s && s.out === out) appendConsole(kind, text);
}

function renderStatus(s) {
  if (ui.session !== s || !ui.status) return;
  const out = s.out;
  if (s.running && out) {
    ui.status.replaceChildren(
      h('span', { class: 'badge run' }, h('span', { class: 'spinner' }), ' Running'),
      ` ${((Date.now() - out.startedAt) / 1000).toFixed(1)}s`,
      h('span', { class: 'muted' }, ` · ${out.opTitle} · ${out.kind === 'cli' ? 'CLI' : 'Python'}`),
    );
    return;
  }
  if (!out || !out.exit) {
    ui.status.replaceChildren('Ready');
    return;
  }
  const { exit } = out;
  const ok = exit.code === 0;
  let label = `Failed${exit.code != null ? ` (exit ${exit.code})` : ''}`;
  if (exit.stopped || exit.aborted) label = 'Stopped';
  if (exit.timedOut) label = 'Timed out';
  if (exit.interrupted) label = 'Interrupted';
  const secs = exit.durationMs != null ? ` ${(exit.durationMs / 1000).toFixed(2)}s` : '';
  const when = ` · ${out.opTitle} · ${out.kind === 'cli' ? 'CLI' : 'Python'}${out.finishedAt ? ` · ${new Date(out.finishedAt).toLocaleTimeString()}` : ''}`;
  ui.status.replaceChildren(h('span', { class: `badge ${ok ? 'ok' : 'err'}` }, ok ? 'Success' : label), secs, h('span', { class: 'muted' }, when));
}

/** Answer card, error hints and output files for a finished run. */
function renderResults(s) {
  const out = s.out;
  if (!out.segments.length) ui.console.replaceChildren(placeholder('(no output)'));
  const candidates = [out.stdout.trim(), ...out.files.filter((f) => !f.binary && /\.json$/i.test(f.name)).map((f) => f.content)];
  ui.answerSlot.replaceChildren();
  for (const text of candidates) {
    const json = safeJson(text);
    const answer = extractAnswer(json);
    // A PII result carries both a redacted text (the answer card) and the entity list.
    // Structured results (forms + tables) can carry several lists: show each as its own table.
    const lists = !answer || typeof json?.RedactedText === 'string' ? findLists(json) : [];
    if (answer || lists.length) {
      if (lists[0] && out.sourceText) {
        const marked = renderAnnotated(out.sourceText, lists[0].rows);
        if (marked) ui.answerSlot.append(marked);
      }
      if (answer) ui.answerSlot.append(renderAnswer(answer));
      for (const list of lists) ui.answerSlot.append(renderTable(list));
      break;
    }
  }
  ui.hintsSlot.replaceChildren();
  if (out.exit?.code !== 0) {
    const hints = findHints(`${out.stderr}\n${out.stdout}`, out);
    if (hints.length) ui.hintsSlot.append(h('div', { class: 'hints' }, h('strong', {}, 'What this usually means'), h('ul', {}, hints.map((t) => h('li', {}, rich(t))))));
  }
  ui.filesSlot.replaceChildren(...out.files.map(renderFile));
}

/* -------------------------------------------------------------------------- */
/* Running code                                                                */
/* -------------------------------------------------------------------------- */

async function run() {
  const s = state.session;
  if (!s || s.running) return;
  const kind = effMode(s);
  const code = getCode(s);
  if (!code.trim()) return;

  const ac = new AbortController();
  const out = newOut(kind, s.op);
  if (s.op.annotate) out.sourceText = String(s.params.text ?? ''); // lets the result highlight entities in place
  s.ac = ac;
  s.out = out;
  s.running = true;
  renderOutputFull(s);
  requestAnimationFrame(() => ui.outCard?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));

  let exit = null;
  try {
    const res = await api('/api/run', { method: 'POST', body: { kind, code }, signal: ac.signal });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (line.trim()) exit = handleEvent(s, out, JSON.parse(line)) ?? exit;
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') exit = { stopped: true, code: null };
    else {
      appendLive(s, out, 'stderr', `\n${e.message}\n`);
      exit = { code: null };
    }
  }

  if (s.out !== out) return; // the session was reset while this run was in flight
  s.running = false;
  s.ac = null;
  out.exit = exit ?? { code: null };
  out.finishedAt = Date.now();
  if (ui.session === s) {
    renderResults(s);
    renderStatus(s);
    updateRunControls(s);
  }
  saveSession(s);
}

function handleEvent(s, out, ev) {
  switch (ev.type) {
    case 'start':
      out.command = ev.command;
      if (ui.session === s && s.out === out) {
        ui.cmdline.hidden = false;
        ui.cmdline.textContent = `$ ${ev.command}`;
      }
      return null;
    case 'stdout':
    case 'stderr':
      appendLive(s, out, ev.type, ev.data);
      return null;
    case 'files':
      out.files = ev.files;
      return null;
    case 'exit':
      return ev;
    default:
      return null;
  }
}

/* ---- results ---- */

function safeJson(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

const joinText = (arr) => (Array.isArray(arr) ? arr.map((c) => c?.text).filter(Boolean).join('') : '');

/** Pull the model's reply text and usage numbers out of the common Bedrock response shapes. */
function extractAnswer(root) {
  if (!root) return null;
  if (typeof root.MediaFileUri === 'string') return { title: 'Uploaded. Use this as the Media file in StartTranscriptionJob', text: root.MediaFileUri, stats: [] };
  if (typeof root.Transcript === 'string' && root.Transcript) return { title: 'Transcript', text: root.Transcript, stats: [] };
  if (typeof root.RedactedText === 'string') return { title: 'Redacted text', text: root.RedactedText, stats: [] };
  if (typeof root.inputTokens === 'number' && !root.output && !root.usage) {
    // CountTokens
    return { title: 'Token count', text: `${root.inputTokens.toLocaleString()} input tokens`, big: true, stats: [] };
  }
  const m = root.response && typeof root.response === 'object' ? root.response : root;
  const headers = root.ResponseMetadata?.HTTPHeaders ?? {};
  const text =
    joinText(m.output?.message?.content) || // Converse and Amazon Nova
    joinText(m.content) || // Anthropic
    m.results?.[0]?.outputText || // Titan
    (typeof m.generation === 'string' ? m.generation : '') || // Llama
    m.outputs?.[0]?.text || // Mistral
    '';
  if (!text) return null;
  const stats = [];
  const add = (label, v) => v != null && v !== '' && stats.push([label, v]);
  add('stop reason', m.stopReason ?? m.stop_reason ?? m.results?.[0]?.completionReason);
  add('stopped at', m.stop_sequence); // Anthropic InvokeModel: which stop sequence matched
  add('input tokens', m.usage?.inputTokens ?? m.usage?.input_tokens ?? m.prompt_token_count ?? headers['x-amzn-bedrock-input-token-count']);
  add('output tokens', m.usage?.outputTokens ?? m.usage?.output_tokens ?? m.generation_token_count ?? headers['x-amzn-bedrock-output-token-count']);
  add('latency', m.metrics?.latencyMs != null ? `${m.metrics.latencyMs} ms` : headers['x-amzn-bedrock-invocation-latency'] ? `${headers['x-amzn-bedrock-invocation-latency']} ms` : null);
  return { text, stats };
}

/** Every non-empty array of objects at the top of a response (e.g. knowledgeBaseSummaries), for list calls. */
function findLists(root) {
  if (!root || typeof root !== 'object') return [];
  const found = [];
  for (const [key, v] of Object.entries(root)) {
    if (!Array.isArray(v) || key === 'ResponseMetadata') continue;
    if (v.every((x) => x && typeof x === 'object' && !Array.isArray(x)) && (v.length || /Summaries$|^items$/i.test(key))) found.push({ key, rows: v });
  }
  return found;
}
const findList = (root) => findLists(root)[0] ?? null;

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000);
  if (Array.isArray(v)) {
    if (v.length && v.every((x) => x && typeof x === 'object')) {
      return v.every((x) => x.Name) ? v.map((x) => x.Name).join(', ') : `${v.length} item${v.length === 1 ? '' : 's'}`;
    }
    return v.map(cellText).join(', ');
  }
  if (typeof v === 'object') {
    if (v.modelArn) return v.modelArn.split('/').pop();
    if (v.Name) return v.Name;
    if ('Value' in v && typeof v.Value !== 'object') return String(v.Value); // e.g. Smile {Value, Confidence}
    if ('Low' in v && 'High' in v) return `${v.Low}-${v.High}`; // e.g. AgeRange
    const json = JSON.stringify(v);
    return json.length > 60 ? `${json.slice(0, 57)}…` : json;
  }
  return String(v);
}

/** The source text with each detected entity highlighted (offsets are in characters, as Comprehend reports them). */
function renderAnnotated(text, rows) {
  const spans = rows
    .filter((r) => Number.isInteger(r.BeginOffset) && Number.isInteger(r.EndOffset) && r.EndOffset > r.BeginOffset)
    .sort((a, b) => a.BeginOffset - b.BeginOffset);
  if (!spans.length) return null;
  const chars = Array.from(text); // code points, matching Python indexing
  const nodes = [];
  let at = 0;
  for (const r of spans) {
    if (r.BeginOffset < at) continue; // overlapping span
    nodes.push(chars.slice(at, r.BeginOffset).join(''));
    nodes.push(h('mark', { class: 'ent', title: `${r.Type}${r.Score != null ? ` · ${cellText(r.Score)}` : ''}` },
      chars.slice(r.BeginOffset, r.EndOffset).join(''), h('small', {}, r.Type)));
    at = r.EndOffset;
  }
  nodes.push(chars.slice(at).join(''));
  return h('div', { class: 'answer' }, h('h3', {}, 'Detected in your text'), h('div', { class: 'text annotated' }, nodes));
}

const TABLE_ROW_LIMIT = 300;
const PREFERRED_COLUMNS = ['Table', 'Row', 'Column', 'Key', 'Label', 'Value', 'Text', 'Type', 'Score', 'BeginOffset', 'EndOffset', 'Name', 'Confidence', 'DetectedText', 'TranscriptionJobName', 'TranscriptionJobStatus', 'LanguageCode', 'CreationTime', 'knowledgeBaseId', 'inferenceProfileId', 'modelId', 'name', 'modelName', 'inferenceProfileName', 'providerName', 'status', 'type', 'inputModalities', 'outputModalities', 'inferenceTypesSupported', 'updatedAt'];

/** Columns that are geometry or bulky detail: the console still has them. */
const HIDDEN_COLUMNS = new Set(['Geometry', 'BoundingBox', 'Polygon', 'Landmarks', 'Pose', 'Quality', 'Instances', 'Aliases', 'Id', 'ParentId', 'ExpenseIndex']);

function renderTable({ key, rows }) {
  const seen = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!seen.includes(k) && !HIDDEN_COLUMNS.has(k)) seen.push(k);
  const columns = [...PREFERRED_COLUMNS.filter((c) => seen.includes(c)), ...seen.filter((c) => !PREFERRED_COLUMNS.includes(c))].slice(0, 7);
  return h('div', { class: 'answer' },
    h('h3', {}, `${key} · ${rows.length} ${rows.length === 1 ? 'item' : 'items'}`),
    rows.length
      ? h('div', { class: 'table-wrap' },
          h('table', { class: 'result-table' },
            h('thead', {}, h('tr', {}, columns.map((c) => h('th', {}, c)))),
            h('tbody', {}, rows.slice(0, TABLE_ROW_LIMIT).map((r) => h('tr', {}, columns.map((c) => h('td', {}, cellText(r[c])))))),
          ),
        )
      : h('p', { class: 'muted' }, 'The list is empty. That is normal if nothing matched, or you have none in this region.'),
    rows.length > TABLE_ROW_LIMIT ? h('p', { class: 'muted' }, `Showing the first ${TABLE_ROW_LIMIT}. The console has everything.`) : null,
    columns.length < seen.length ? h('p', { class: 'muted' }, `Showing ${columns.length} of ${seen.length} columns; the console has all of them.`) : null,
  );
}

function renderAnswer({ title = 'Model reply', text, stats, big }) {
  return h('div', { class: 'answer' },
    h('h3', {}, title),
    h('div', { class: `text${big ? ' big' : ''}` }, text),
    stats.length ? h('div', { class: 'stats' }, stats.map(([k, v]) => h('span', { class: 'stat' }, `${k} `, h('b', {}, String(v))))) : null,
  );
}

function renderFile(f) {
  let body;
  if (f.binary) body = `(binary file, ${f.size} bytes)`;
  else {
    const json = safeJson(f.content);
    body = json ? JSON.stringify(json, null, 2) : f.content;
    if (f.truncated) body += '\n… (truncated)';
  }
  return h('div', { class: 'file console-wrap' },
    h('p', { class: 'console-label' }, 'Output file ', h('span', { class: 'file-name' }, f.name), ` · ${f.size} bytes`),
    h('pre', { class: 'console', tabindex: '0' }, body),
  );
}

const HINTS = [
  [/ExpiredToken|token.*expired|SSO.*(expired|invalid)|Error loading SSO Token|SSO session/i, () => `Your credentials expired. Run \`aws sso login${state.config.profile ? ` --profile ${state.config.profile}` : ''}\` in a terminal, then click Re-check.`],
  [/Unable to locate credentials|NoCredentialsError|ProfileNotFound|could not be found/i, () => 'No usable credentials. Check `AWS_PROFILE` in `.env` against `aws configure list-profiles`.'],
  [/on-demand throughput isn.?t supported|inference profile/i, () => 'This model must be called through an inference profile. Use an ID with a prefix such as `us.`, `eu.`, `apac.` or `global.`, or search the model list (the Model ID field) for one.'],
  [/AccessDenied|not authorized to perform/i, (out) => `Access denied. The IAM identity needs \`${(out.iam ?? 'the Bedrock invoke permission').split(' ')[0]}\`${!out.iam || out.iam.startsWith('bedrock') ? ', and the model must be available to your account in this region' : ''}.`],
  [/CountTokens operation.*(doesn't support counting tokens|identifier is invalid)/i, () => 'CountTokens only works for some models and needs a plain foundation model ID, with no `us.` / `apac.` / `global.` prefix. Newer Claude models and Nova do not support it. Open the Model ID picker: it checks which of your models do. Known good: `anthropic.claude-haiku-4-5-20251001-v1:0`.'],
  [/ResourceNotFoundException|model identifier is invalid|invalid model/i, (out) => (out.opId?.startsWith('CountTokens') ? null : 'That model ID is not valid in this region. Open the Model ID picker to see what your account can use.')],
  [/FileNotFoundError|No such file or directory|Error parsing parameter '--image-bytes'/i, () => 'The file field must be the path of a real file on this computer (or, for images and documents, an `s3://bucket/key` URI). The sample chips fill in a working path.'],
  [/NoSuchBucket|specified bucket does not exist/i, () => 'That S3 bucket does not exist. Enter one of your own buckets in this region, or create one with `aws s3 mb s3://your-unique-name --region <region>`.'],
  [/Invalid bucket name|Bucket.*must not be empty|Invalid length for parameter Bucket/i, () => 'Enter the name of an existing S3 bucket in this region.'],
  [/InvalidParameterException|Unsupported.*document|UnsupportedDocumentException/i, (out) => (out.opId?.match(/Document|Expense/) ? 'Textract accepts JPEG and PNG as bytes (up to 5 MB), and a one-page PDF/TIFF from S3.' : null)],
  [/InvalidImageFormatException/i, () => 'Rekognition accepts JPEG and PNG images only (up to 5 MB as bytes).'],
  [/InvalidS3ObjectException|Unable to get object metadata from S3/i, () => 'The service could not read that S3 object. Check the bucket and key, that the bucket is in this region, and that you can `s3:GetObject` it.'],
  [/ConflictException|already exists/i, (out) => (out.opId === 'StartTranscriptionJob' ? 'Transcription job names must be unique in an account and region. Change the Job name and run again.' : null)],
  [/requested job couldn.?t be found/i, () => 'No job with that name in this account and region. Run ListTranscriptionJobs to see what exists, or start one first.'],
  [/BadRequestException/i, (out) => (out.opId === 'StartTranscriptionJob' ? 'Transcribe could not use that file. The S3 object must exist, be an audio/video format Transcribe supports, live in the same region as this page, and be readable by your identity.' : null)],
  [/UnsupportedLanguageException|language.*not supported/i, () => 'PII detection supports English (`en`) and Spanish (`es`) only. Use DetectEntities for other languages.'],
  [/ThrottlingException|Too many requests/i, () => 'Throttled. Wait a few seconds and retry.'],
  [/MissingDependencyException|botocore\[crt\]/i, () => 'boto3 needs the `crt` extra for this credential type (for example `aws login`). Run `npm run setup:python` to install it.'],
  [/No module named 'boto3'|ModuleNotFoundError/i, () => 'Run `npm run setup:python` (uses uv) to create the `.venv` with boto3.'],
  [/EndpointConnectionError|Could not connect to the endpoint/i, () => 'Cannot reach the endpoint. Check your network, and that the service exists in this region.'],
  [/Python 3 not found|PYTHON_BIN/i, () => 'Install uv and run `npm run setup:python`, or set `PYTHON_BIN` in `.env`.'],
  [/exceeded RUN_TIMEOUT_SECONDS/i, () => 'Raise `RUN_TIMEOUT_SECONDS` in `.env` if this call legitimately takes longer.'],
];
function findHints(text, out) {
  return HINTS.filter(([re]) => re.test(text)).map(([, msg]) => msg(out)).filter(Boolean);
}

/* -------------------------------------------------------------------------- */
/* Wiring                                                                      */
/* -------------------------------------------------------------------------- */

document.addEventListener('mousedown', (e) => {
  if (ui.combo && !ui.combo.el.contains(e.target)) ui.combo.close();
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    run();
  }
});
/* currency picker (top right): INR by default, USD optional, editable exchange rate */
const curSel = $('#cur');
const rateInput = $('#rate');
const syncCurrencyUi = () => {
  curSel.value = money.currency;
  rateInput.value = String(money.rate);
  $('#rate-wrap').hidden = money.currency !== 'INR';
};
curSel.addEventListener('change', () => {
  money.currency = curSel.value === 'USD' ? 'USD' : 'INR';
  store.set('currency', money.currency);
  syncCurrencyUi();
  refreshCosts();
});
rateInput.addEventListener('input', () => {
  const v = parseFloat(rateInput.value);
  if (!(v > 0)) return; // keep the last good rate until the field holds a valid number
  money.rate = v;
  store.set('rate', v);
  refreshCosts();
});
rateInput.addEventListener('blur', syncCurrencyUi); // an empty or invalid entry snaps back to the saved rate
syncCurrencyUi();

$('#recheck').addEventListener('click', async () => {
  state.config = (await (await fetch('/api/bootstrap')).json()).config;
  checkStatus();
});

boot().catch((e) => {
  $('#main').replaceChildren(h('p', { class: 'pad' }, `Could not reach the studio server: ${e.message}`));
});
