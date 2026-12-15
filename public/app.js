/* AWS Learning Studio - front end (plain ES modules, no build step). */

const $ = (sel, root = document) => root.querySelector(sel);

/** Tiny DOM builder. Text is always set via text nodes (never innerHTML). */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'hidden', 'textContent'].includes(k)) el[k] = v;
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
  svc: null,
  op: null,
  params: {},
  mode: 'python',
  code: { python: '', cli: '' },
  edited: { python: false, cli: false },
  running: false,
  ac: null,
  status: null, // result of /api/status
  checking: false,
  sessionModel: null, // model chosen this session (shared across operations)
  loadedModels: [],
};

const store = {
  get: (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(`studio.${k}`)) ?? d;
    } catch {
      return d;
    }
  },
  set: (k, v) => localStorage.setItem(`studio.${k}`, JSON.stringify(v)),
};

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
/* Boot                                                                        */
/* -------------------------------------------------------------------------- */

async function boot() {
  const r = await fetch('/api/bootstrap');
  const data = await r.json();
  state.token = data.token;
  state.config = data.config;
  state.services = data.services;

  const last = store.get('last', {});
  const svc = state.services.find((s) => s.id === last.svc) ?? state.services[0];
  state.mode = last.mode === 'cli' ? 'cli' : 'python';
  renderSidebar();
  renderPills();
  selectOp(svc, svc.operations.find((o) => o.id === last.op) ?? svc.operations[0]);
  checkStatus();
}

async function checkStatus() {
  state.checking = true;
  renderPills();
  try {
    const r = await api('/api/status');
    state.status = await r.json();
  } catch (e) {
    state.status = null;
  }
  state.checking = false;
  renderPills();
  renderBanner();
}

/* -------------------------------------------------------------------------- */
/* Top bar and banner                                                          */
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

/* -------------------------------------------------------------------------- */
/* Sidebar                                                                     */
/* -------------------------------------------------------------------------- */

function renderSidebar() {
  const side = $('#sidebar');
  side.replaceChildren(
    ...state.services.map((svc) =>
      h('nav', { 'aria-label': svc.name },
        h('div', { class: 'svc-title' }, svc.name),
        svc.operations.map((op) =>
          h('button', {
            class: `op-btn${state.op === op ? ' active' : ''}`,
            onclick: () => selectOp(svc, op),
            'aria-current': state.op === op ? 'page' : null,
          }, h('span', {}, op.title), op.streaming ? h('span', { class: 'tag' }, 'stream') : null),
        ),
      ),
    ),
    h('p', { class: 'sidebar-note' }, 'More services plug in from ', h('code', {}, 'server/services/'), '.'),
  );
}

/* -------------------------------------------------------------------------- */
/* Operation page                                                              */
/* -------------------------------------------------------------------------- */

let ui = {}; // references to live DOM nodes of the current operation page

function selectOp(svc, op) {
  if (state.running) state.ac?.abort();
  state.svc = svc;
  state.op = op;
  state.edited = { python: false, cli: false };
  const saved = store.get(`params.${op.id}`, {});
  state.params = {};
  for (const f of op.fields) {
    let v = saved[f.name] ?? f.default;
    if (f.name === 'modelId') v = state.sessionModel ?? f.default;
    state.params[f.name] = v;
  }
  if (state.mode === 'cli' && !op.cliSupported) state.mode = 'python';
  store.set('last', { svc: svc.id, op: op.id, mode: state.mode });
  renderSidebar();
  renderOpPage();
  generateCode();
}

function renderOpPage() {
  const { op, svc } = state;
  ui = {};

  const learn = h('details', { class: 'card learn', open: true },
    h('summary', {}, 'Concepts and things to try'),
    h('div', { class: 'learn-grid' },
      h('div', {}, h('h3', {}, 'How it works'), h('ul', {}, op.concepts.map((c) => h('li', {}, rich(c))))),
      h('div', {},
        h('h3', {}, 'Try this'),
        h('ul', {}, op.tryThis.map((c) => h('li', {}, rich(c)))),
        h('p', { class: 'iam' }, h('strong', {}, 'IAM permission: '), h('code', {}, op.iam)),
      ),
    ),
  );

  ui.codeArea = h('textarea', {
    class: 'code',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
    'aria-label': 'Code to run (editable)',
    oninput: (e) => {
      state.code[state.mode] = e.target.value;
      state.edited[state.mode] = true;
      updateEditedHint();
    },
    onkeydown: onCodeKey,
  });
  ui.noteBox = h('div', { class: 'note', hidden: true });
  ui.pyTab = h('button', { class: 'tab', onclick: () => setMode('python') }, 'Python (boto3)');
  ui.cliTab = h('button', { class: 'tab', onclick: () => setMode('cli'), title: op.cliSupported ? '' : 'Not available for this operation' }, 'AWS CLI');
  ui.runBtn = h('button', { class: 'btn primary', onclick: run, title: 'Ctrl+Enter' }, '▶ Run');
  ui.stopBtn = h('button', { class: 'btn danger', onclick: () => state.ac?.abort(), hidden: true }, '■ Stop');
  ui.editedHint = h('span', { class: 'edited', hidden: true }, 'Edited by hand. Changing a parameter regenerates the code.');
  ui.codeFoot = h('div', { class: 'code-foot' },
    ui.runBtn, ui.stopBtn,
    h('button', { class: 'btn', onclick: copyCode }, 'Copy'),
    h('button', { class: 'btn', onclick: () => generateCode() }, 'Reset'),
    ui.editedHint,
    h('span', { class: 'spacer' }),
    h('span', { class: 'muted', style: 'font-size:12px' }, 'Runs on this machine with your CLI profile'),
  );
  ui.codeWrap = h('div', { class: 'code-wrap' }, ui.codeArea);

  const form = h('section', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', {}, 'Parameters')),
    h('div', { class: 'card-b' }, op.fields.map(renderField)),
  );
  const code = h('section', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', {}, 'Code'), h('div', { class: 'tabs', role: 'tablist' }, ui.pyTab, ui.cliTab)),
    ui.codeWrap, ui.noteBox, ui.codeFoot,
  );

  // Output
  ui.status = h('div', { class: 'status muted' }, 'Ready');
  ui.outBody = h('div', {});
  const output = h('section', { class: 'card', 'aria-live': 'polite' },
    h('div', { class: 'card-h' }, h('h2', {}, 'Output'), ui.status),
    ui.outBody,
  );
  resetOutput();

  $('#main').replaceChildren(
    h('div', { class: 'op-head' },
      h('h1', {}, op.title, op.streaming ? h('span', { class: 'tag' }, 'streaming') : null),
      h('p', {}, op.summary),
      h('div', { class: 'op-links' },
        h('a', { href: op.docs, target: '_blank', rel: 'noreferrer' }, 'API reference ↗'),
        op.cliDocs ? h('a', { href: op.cliDocs, target: '_blank', rel: 'noreferrer' }, 'CLI reference ↗') : null,
        h('a', { href: svc.docs, target: '_blank', rel: 'noreferrer' }, `${svc.short} guide ↗`),
      ),
    ),
    learn,
    h('div', { class: 'workbench' }, form, code),
    output,
  );
  syncModeUi();
  syncCodeArea();
}

/* ---- form fields ---- */

function renderField(f) {
  const set = (value) => {
    state.params[f.name] = value;
    if (f.name === 'modelId') state.sessionModel = value;
    else persistParams();
    scheduleGenerate();
  };
  const help = f.help ? h('div', { class: 'help' }, f.help) : null;
  const id = `f-${f.name}`;
  const value = state.params[f.name];

  if (f.type === 'checkbox') {
    return h('div', { class: 'field' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', id, checked: !!value, onchange: (e) => set(e.target.checked) }), f.label),
      help,
    );
  }
  if (f.type === 'range') {
    const out = h('span', { class: 'muted' }, String(value));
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
  if (f.type === 'model') return renderModelField(f, value, set, help, id);
  return h('div', { class: 'field' },
    h('label', { class: 'lbl', for: id }, f.label),
    h('input', { type: 'text', id, value, oninput: (e) => set(e.target.value) }),
    help,
  );
}

function renderModelField(f, value, set, help, id) {
  const input = h('input', {
    type: 'text', id, value, list: 'model-options', spellcheck: 'false', autocomplete: 'off',
    oninput: (e) => set(e.target.value.trim()),
  });
  const datalist = h('datalist', { id: 'model-options' });
  const fillOptions = () => {
    const opts = [...state.svc.modelPresets.map((m) => ({ id: m.id, label: m.label })), ...state.loadedModels];
    datalist.replaceChildren(...opts.map((m) => h('option', { value: m.id }, m.label)));
  };
  fillOptions();
  const msg = h('div', { class: 'help' });
  const chips = h('div', { class: 'chips' },
    state.svc.modelPresets.map((m) =>
      h('button', { type: 'button', class: 'chip', title: m.id, onclick: () => { input.value = m.id; set(m.id); } }, m.label.replace(/^Amazon /, '')),
    ),
    h('button', {
      type: 'button', class: 'chip link',
      title: 'Ask your AWS account which text models it can use in this region',
      onclick: async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        msg.textContent = 'Loading models from your account…';
        try {
          const r = await api(`/api/models/${state.svc.id}`);
          const data = await r.json();
          if (!r.ok) throw new Error(data.error);
          state.loadedModels = data.models.map((m) => ({ id: m.id, label: `${m.label} (${m.kind})` }));
          fillOptions();
          msg.textContent = `${data.models.length} models in ${data.region}. Click the field and pick one (or type to filter).`;
          input.focus();
        } catch (err) {
          msg.textContent = `Could not load models: ${err.message}`;
        }
        btn.disabled = false;
      },
    }, 'Load my models'),
  );
  return h('div', { class: 'field' }, h('label', { class: 'lbl', for: id }, f.label), input, datalist, chips, msg, help);
}

function persistParams() {
  const { modelId, ...rest } = state.params;
  store.set(`params.${state.op.id}`, rest);
}

/* ---- code generation ---- */

let genTimer;
let genSeq = 0;
function scheduleGenerate() {
  clearTimeout(genTimer);
  genTimer = setTimeout(generateCode, 120);
}

async function generateCode() {
  const seq = ++genSeq;
  try {
    const r = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ serviceId: state.svc.id, opId: state.op.id, params: state.params }),
    });
    const out = await r.json();
    if (seq !== genSeq || !r.ok) return;
    state.code = { python: out.python, cli: out.cli ?? '' };
    state.edited = { python: false, cli: false };
    syncCodeArea();
  } catch (e) {
    ui.codeArea.value = `# Could not generate code: ${e.message}`;
  }
}

function setMode(mode) {
  if (mode === 'cli' && !state.op.cliSupported) {
    state.mode = 'cli'; // show the explanation instead of an editor
  } else {
    state.mode = mode;
  }
  store.set('last', { svc: state.svc.id, op: state.op.id, mode: state.mode });
  syncModeUi();
  syncCodeArea();
}

function syncModeUi() {
  const cli = state.mode === 'cli';
  ui.pyTab.classList.toggle('active', !cli);
  ui.cliTab.classList.toggle('active', cli);
  ui.pyTab.setAttribute('aria-selected', String(!cli));
  ui.cliTab.setAttribute('aria-selected', String(cli));
  if (!state.op.cliSupported) ui.cliTab.title = 'Not available for this operation (click to see why)';
}

function syncCodeArea() {
  const blocked = state.mode === 'cli' && !state.op.cliSupported;
  ui.codeWrap.hidden = blocked;
  ui.noteBox.hidden = !blocked;
  ui.runBtn.disabled = blocked || state.running;
  if (blocked) {
    ui.noteBox.replaceChildren(
      h('p', {}, h('strong', {}, 'No AWS CLI command for this operation.')),
      h('p', {}, rich(state.op.cliNote ?? '')),
      h('button', { class: 'btn', onclick: () => setMode('python') }, 'Switch to Python'),
    );
  } else {
    ui.codeArea.value = state.code[state.mode] ?? '';
    ui.codeArea.rows = Math.min(32, Math.max(14, ui.codeArea.value.split('\n').length + 1));
  }
  updateEditedHint();
}

function updateEditedHint() {
  ui.editedHint.hidden = !state.edited[state.mode];
}

function onCodeKey(e) {
  if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault();
    const ta = e.target;
    const { selectionStart: s, selectionEnd: en } = ta;
    ta.setRangeText('    ', s, en, 'end');
    ta.dispatchEvent(new Event('input'));
  }
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(state.code[state.mode]);
    flashStatus('Copied to clipboard');
  } catch {
    flashStatus('Copy failed: select the code and copy manually');
  }
}

function flashStatus(text) {
  if (state.running) return;
  const prev = ui.status.cloneNode(true);
  ui.status.replaceChildren(text);
  setTimeout(() => !state.running && ui.status.replaceChildren(...prev.childNodes), 1500);
}

/* -------------------------------------------------------------------------- */
/* Running code                                                                */
/* -------------------------------------------------------------------------- */

let out = null; // per-run output bookkeeping

function resetOutput() {
  out = { stdout: '', stderr: '', files: [], lastKind: null, lastNode: null, command: '' };
  ui.cmdline = h('div', { class: 'cmdline', hidden: true });
  ui.answerSlot = h('div', {});
  ui.hintsSlot = h('div', {});
  ui.console = h('pre', { class: 'console', tabindex: '0', 'aria-label': 'Console output' }, h('span', { class: 'empty' }, 'Output appears here. Press Run (Ctrl+Enter).'));
  ui.filesSlot = h('div', {});
  ui.outBody.replaceChildren(
    ui.cmdline, ui.answerSlot, ui.hintsSlot,
    h('div', { class: 'console-wrap' }, h('p', { class: 'console-label' }, 'Console'), ui.console),
    ui.filesSlot,
  );
}

function appendConsole(kind, text) {
  if (out.lastKind === null) ui.console.replaceChildren();
  const stick = ui.console.scrollHeight - ui.console.scrollTop - ui.console.clientHeight < 40;
  if (out.lastKind === kind) {
    out.lastNode.data += text;
  } else {
    const node = document.createTextNode(text);
    ui.console.append(kind === 'stderr' ? h('span', { class: 'err' }, node) : node);
    out.lastKind = kind;
    out.lastNode = node;
  }
  if (stick) ui.console.scrollTop = ui.console.scrollHeight;
}

let timer;
function setRunning(on) {
  state.running = on;
  ui.runBtn.disabled = on || (state.mode === 'cli' && !state.op.cliSupported);
  ui.stopBtn.hidden = !on;
  clearInterval(timer);
  if (on) {
    const t0 = performance.now();
    const tick = () => ui.status.replaceChildren(h('span', { class: 'badge run' }, h('span', { class: 'spinner' }), ' Running'), ` ${((performance.now() - t0) / 1000).toFixed(1)}s`);
    tick();
    timer = setInterval(tick, 100);
  }
}

async function run() {
  if (state.running) return;
  const kind = state.mode;
  const code = state.code[kind];
  if (!code?.trim() || (kind === 'cli' && !state.op.cliSupported)) return;

  resetOutput();
  const pageUi = ui;
  const ac = new AbortController();
  state.ac = ac;
  setRunning(true);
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
        if (line.trim()) exit = handleEvent(JSON.parse(line)) ?? exit;
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') exit = { stopped: true };
    else {
      appendConsole('stderr', `\n${e.message}\n`);
      exit = { code: null };
    }
  }
  if (ui !== pageUi) {
    // The user switched operations mid-run; don't write into the new page.
    state.running = false;
    clearInterval(timer);
    return;
  }
  setRunning(false);
  finishRun(exit ?? { code: null });
}

function handleEvent(ev) {
  switch (ev.type) {
    case 'start':
      out.command = ev.command;
      ui.cmdline.hidden = false;
      ui.cmdline.textContent = `$ ${ev.command}`;
      return null;
    case 'stdout':
      out.stdout += ev.data;
      appendConsole('stdout', ev.data);
      return null;
    case 'stderr':
      out.stderr += ev.data;
      appendConsole('stderr', ev.data);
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

function finishRun(exit) {
  const ok = exit.code === 0;
  const secs = exit.durationMs != null ? ` ${(exit.durationMs / 1000).toFixed(2)}s` : '';
  let label = `Failed${exit.code != null ? ` (exit ${exit.code})` : ''}`;
  if (exit.stopped || exit.aborted) label = 'Stopped';
  if (exit.timedOut) label = 'Timed out';
  ui.status.replaceChildren(h('span', { class: `badge ${ok ? 'ok' : 'err'}` }, ok ? 'Success' : label), secs);
  if (out.lastKind === null) ui.console.replaceChildren(h('span', { class: 'empty' }, '(no output)'));

  // Answer card: try the console JSON, then any JSON output files.
  const candidates = [out.stdout.trim(), ...out.files.filter((f) => !f.binary && /\.json$/i.test(f.name)).map((f) => f.content)];
  for (const text of candidates) {
    const answer = extractAnswer(safeJson(text));
    if (answer) {
      ui.answerSlot.replaceChildren(renderAnswer(answer));
      break;
    }
  }

  if (!ok) {
    const hints = findHints(out.stderr + '\n' + out.stdout);
    if (hints.length) ui.hintsSlot.replaceChildren(h('div', { class: 'hints' }, h('strong', {}, 'What this usually means'), h('ul', {}, hints.map((t) => h('li', {}, rich(t))))));
  }

  ui.filesSlot.replaceChildren(...out.files.map(renderFile));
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
  add('stop reason', m.stopReason ?? m.stop_reason ?? m.stop_reason ?? m.results?.[0]?.completionReason);
  add('input tokens', m.usage?.inputTokens ?? m.usage?.input_tokens ?? m.prompt_token_count ?? headers['x-amzn-bedrock-input-token-count']);
  add('output tokens', m.usage?.outputTokens ?? m.usage?.output_tokens ?? m.generation_token_count ?? headers['x-amzn-bedrock-output-token-count']);
  add('latency', m.metrics?.latencyMs != null ? `${m.metrics.latencyMs} ms` : headers['x-amzn-bedrock-invocation-latency'] ? `${headers['x-amzn-bedrock-invocation-latency']} ms` : null);
  return { text, stats };
}

function renderAnswer({ text, stats }) {
  return h('div', { class: 'answer' },
    h('h3', {}, 'Model reply'),
    h('div', { class: 'text' }, text),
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
  [/on-demand throughput isn.?t supported|inference profile/i, () => 'This model must be called through an inference profile. Use an ID with a prefix such as `us.`, `eu.`, `apac.` or `global.`, or pick one with "Load my models".'],
  [/AccessDeniedException|not authorized to perform/i, () => `Access denied. The IAM identity needs \`${state.op.iam.split(' ')[0]}\`, and the model must be available to your account in this region.`],
  [/ResourceNotFoundException|model identifier is invalid|invalid model/i, () => 'That model ID is not valid in this region. Click "Load my models" to see what you can use.'],
  [/ThrottlingException|Too many requests/i, () => 'Throttled. Wait a few seconds and retry.'],
  [/No module named 'boto3'|ModuleNotFoundError/i, () => 'Run `npm run setup:python` (uses uv) to create the `.venv` with boto3.'],
  [/EndpointConnectionError|Could not connect to the endpoint/i, () => 'Cannot reach the endpoint. Check your network, and that the service exists in this region.'],
  [/Python 3 not found|PYTHON_BIN/i, () => 'Install uv and run `npm run setup:python`, or set `PYTHON_BIN` in `.env`.'],
  [/exceeded RUN_TIMEOUT_SECONDS/i, () => 'Raise `RUN_TIMEOUT_SECONDS` in `.env` if this call legitimately takes longer.'],
];
function findHints(text) {
  return HINTS.filter(([re]) => re.test(text)).map(([, msg]) => msg());
}

/* -------------------------------------------------------------------------- */
/* Wiring                                                                      */
/* -------------------------------------------------------------------------- */

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    run();
  }
});
$('#recheck').addEventListener('click', async () => {
  state.config = (await (await fetch('/api/bootstrap')).json()).config;
  checkStatus();
});

boot().catch((e) => {
  $('#main').replaceChildren(h('p', { class: 'pad' }, `Could not reach the studio server: ${e.message}`));
});
