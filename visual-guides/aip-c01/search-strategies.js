(() => {
  const scenarios = [
    {
      name: 'AWS Generative AI Lens', query: 'How do I evaluate a RAG system?', terms: ['evaluate', 'rag', 'system'],
      source: ['AWS Generative AI Lens guidance', 'https://docs.aws.amazon.com/wellarchitected/latest/generative-ai-lens/'],
      docs: [
        ['A', 'Measure retrieval and answer quality', 'Performance', .97, .98],
        ['B', 'Evaluate a RAG system with test prompts', 'Performance', .90, .94],
        ['C', 'Ground truth datasets for model evaluation', 'Performance', .94, .80],
        ['D', 'Guardrails for harmful model responses', 'Security', .77, .52],
        ['E', 'Track inference cost and latency', 'Cost', .48, .18],
        ['F', 'Protect sensitive data in prompts', 'Security', .69, .44]
      ]
    },
    {
      name: 'Movies', query: 'Find a movie about an astronaut stranded on Mars', terms: ['astronaut', 'stranded', 'mars'],
      docs: [
        ['A', 'The Martian — survival on Mars', 'Science fiction', .97, .99],
        ['B', 'An astronaut stranded far from Earth', 'Science fiction', .93, .88],
        ['C', 'Interstellar — a journey through space', 'Science fiction', .94, .86],
        ['D', 'Apollo 13 — a spacecraft emergency', 'Historical drama', .84, .68],
        ['E', 'The Grand Budapest Hotel — a comedy', 'Comedy', .42, .10],
        ['F', 'A documentary about Mars exploration', 'Documentary', .78, .54]
      ]
    },
    {
      name: 'Public transit', query: 'Where can I find the bus 24 timetable?', terms: ['bus', '24', 'timetable'],
      docs: [
        ['A', 'Bus 24 timetable and departure times', 'Bus', .96, .99],
        ['B', 'Route 24 weekday bus schedule', 'Bus', .94, .96],
        ['C', 'Find departure times for local buses', 'Bus', .97, .82],
        ['D', 'Bus 42 timetable', 'Bus', .85, .48],
        ['E', 'City rail fare zones', 'Rail', .50, .15],
        ['F', 'Bus stop accessibility information', 'Accessibility', .72, .32]
      ]
    }
  ];
  const ns = 'http://www.w3.org/2000/svg';
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function svg(tag, attrs, text) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function panel(title) {
    const box = element('div', 'demo-panel');
    box.append(element('h3', '', title));
    return box;
  }
  function selectControl(label, options, value, onChange) {
    const wrapper = element('label', '', label);
    const select = element('select');
    for (const [key, text] of options) {
      const option = element('option', '', text);
      option.value = key;
      select.append(option);
    }
    select.value = value;
    select.addEventListener('change', () => onChange(select.value));
    wrapper.append(select);
    return wrapper;
  }
  function words(text) { return text.toLowerCase().match(/[a-z0-9]+/g) || []; }
  function docsFor(scenario) {
    return scenario.docs.map(([id, title, group, semantic, relevance]) => ({
      id, title, group, semantic, relevance,
      keyword: words(title).filter(word => scenario.terms.includes(word)).length
    }));
  }
  function ranked(docs, key) {
    return [...docs].sort((a, b) => b[key] - a[key] || a.id.localeCompare(b.id));
  }
  function defaultGroup(scenario) {
    const docs = docsFor(scenario);
    const first = ranked(docs, 'semantic')[0].group;
    return docs.find(doc => doc.group !== first)?.group || first;
  }
  function highlight(text, terms) {
    const fragment = document.createDocumentFragment();
    for (const part of text.split(/([a-zA-Z0-9]+)/)) {
      fragment.append(terms.includes(part.toLowerCase()) ? element('mark', '', part) : document.createTextNode(part));
    }
    return fragment;
  }
  function results(title, docs, metric, terms = []) {
    const box = panel(title);
    const list = element('ol', 'result-list');
    if (!docs.length) box.append(element('p', '', 'No matching documents.'));
    docs.forEach((doc, index) => {
      const row = element('li', 'result-row');
      const content = element('div');
      const titleNode = element('div', 'result-title');
      titleNode.append(highlight(doc.title, terms));
      content.append(titleNode, element('div', 'result-meta', `Doc ${doc.id} · ${doc.group} · ${metric(doc)}`));
      row.append(element('span', 'result-rank', String(index + 1)), content);
      list.append(row);
    });
    box.append(list);
    return box;
  }
  function semanticPlot(docs) {
    const box = panel('Illustrative vector space');
    const plot = svg('svg', { viewBox: '0 0 240 195', class: 'demo-plot', role: 'img', 'aria-label': 'Schematic distances from documents to the query' });
    for (const r of [30, 60, 88]) plot.append(svg('circle', { cx: 120, cy: 96, r, fill: 'none', stroke: 'currentColor', opacity: .25, 'stroke-dasharray': '4 4' }));
    for (const [index, doc] of docs.entries()) {
      const angle = index * Math.PI / 3 - Math.PI / 3;
      const distance = 115 * Math.sqrt(1 - doc.semantic);
      const x = 120 + distance * Math.cos(angle);
      const y = 96 + distance * Math.sin(angle);
      plot.append(svg('circle', { cx: x, cy: y, r: 7, fill: '#397db3', stroke: '#fff', 'stroke-width': 1.5 }));
      plot.append(svg('text', { x: x + 9, y: y - 6, fill: 'currentColor', 'font-size': 11 }, doc.id));
    }
    plot.append(svg('path', { d: 'm120 88 8 8-8 8-8-8z', fill: '#e68619', stroke: '#fff' }));
    plot.append(svg('text', { x: 130, y: 108, fill: 'currentColor', 'font-size': 11 }, 'Query'));
    box.append(plot, element('p', '', 'Schematic projection. Nearby points suggest similar meaning.'));
    return box;
  }
  function fuse(docs, k) {
    const semantic = ranked(docs, 'semantic').slice(0, k);
    const keyword = ranked(docs.filter(doc => doc.keyword > 0), 'keyword').slice(0, k);
    const scores = new Map();
    for (const list of [semantic, keyword]) {
      list.forEach((doc, i) => scores.set(doc.id, (scores.get(doc.id) || 0) + 1 / (60 + i + 1)));
    }
    const combined = docs.filter(doc => scores.has(doc.id)).map(doc => ({ ...doc, fusion: scores.get(doc.id),
      semanticRank: semantic.findIndex(item => item.id === doc.id) + 1,
      keywordRank: keyword.findIndex(item => item.id === doc.id) + 1 }));
    return { semantic, keyword, combined: ranked(combined, 'fusion') };
  }
  function movementPlot(before, after) {
    const box = panel('Rank movement');
    box.classList.add('rank-movement');
    const height = 42 + before.length * 28;
    const plot = svg('svg', { viewBox: `0 0 320 ${height}`, class: 'demo-plot', role: 'img',
      'aria-label': 'Lines connect each document’s original and reranked positions' });
    plot.append(svg('text', { x: 8, y: 15, fill: 'currentColor', 'font-size': 12 }, 'Retrieved'),
      svg('text', { x: 252, y: 15, fill: 'currentColor', 'font-size': 12 }, 'Reranked'));
    before.forEach((doc, index) => {
      const y1 = 34 + index * 28;
      const y2 = 34 + after.findIndex(item => item.id === doc.id) * 28;
      const color = y2 < y1 ? '#19846e' : y2 > y1 ? '#c46a00' : '#6486aa';
      plot.append(svg('path', { d: `M64 ${y1} C125 ${y1}, 195 ${y2}, 254 ${y2}`, stroke: color, 'stroke-width': 2, fill: 'none', opacity: .8 }),
        svg('circle', { cx: 64, cy: y1, r: 4, fill: color }),
        svg('circle', { cx: 254, cy: y2, r: 4, fill: color }),
        svg('text', { x: 8, y: y1 + 4, fill: 'currentColor', 'font-size': 12 }, `#${index + 1} · ${doc.id}`),
        svg('text', { x: 262, y: y2 + 4, fill: 'currentColor', 'font-size': 12 }, `#${after.findIndex(item => item.id === doc.id) + 1} · ${doc.id}`));
    });
    box.append(plot, element('p', '', 'Green moves up, orange moves down, blue stays in place.'));
    return box;
  }
  function setupDemo(root) {
    const mode = root.dataset.mode;
    const state = { scenario: 0, k: 3, group: '', filter: 'during' };
    const controls = element('div', 'demo-controls');
    const query = element('p', 'demo-query');
    const panels = element('div', 'demo-panels');
    const foot = element('p', 'demo-foot', 'Offline simulation · Semantic and reranker scores are illustrative. Keyword matching counts exact query terms.');
    const source = element('p', 'demo-foot');
    const redraw = () => {
      const scenario = scenarios[state.scenario];
      const docs = docsFor(scenario);
      query.textContent = `Query: “${scenario.query}”`;
      source.replaceChildren();
      if (scenario.source) {
        source.append(document.createTextNode('Example topic · '));
        const link = element('a', '', scenario.source[0]);
        link.href = scenario.source[1];
        source.append(link, document.createTextNode(' · Document titles are illustrative summaries.'));
      } else {
        source.textContent = 'Illustrative catalog entries for this example.';
      }
      panels.replaceChildren();
      const sem = ranked(docs, 'semantic');
      const kw = ranked(docs.filter(doc => doc.keyword > 0), 'keyword');
      const semanticMetric = doc => `Similarity ${doc.semantic.toFixed(2)}`;
      const keywordMetric = doc => `${doc.keyword} matching term${doc.keyword === 1 ? '' : 's'}`;
      if (mode === 'semantic') {
        panels.append(semanticPlot(docs), results('Nearest vectors', sem.slice(0, state.k), semanticMetric));
      } else if (mode === 'keyword') {
        panels.append(results('Matched terms', kw.slice(0, state.k), keywordMetric, scenario.terms));
        const box = panel('Query terms');
        scenario.terms.forEach(term => box.append(element('p', '', term)));
        box.append(element('p', '', 'Only documents containing these exact terms are included in this simplified example.'));
        panels.append(box);
      } else if (mode === 'hybrid') {
        const fused = fuse(docs, state.k);
        panels.append(results('Semantic candidates', fused.semantic, semanticMetric),
          results('Keyword candidates', fused.keyword, keywordMetric, scenario.terms),
          results('Combined RRF ranking', fused.combined.slice(0, state.k), doc => `RRF ${doc.fusion.toFixed(4)} · S${doc.semanticRank || '–'} / K${doc.keywordRank || '–'}`));
      } else if (mode === 'reranking') {
        const candidates = sem.slice(0, state.k);
        const reranked = ranked(candidates, 'relevance');
        panels.append(results('Retrieved candidates', candidates, semanticMetric),
          results('After reranking', reranked, doc => `Relevance ${doc.relevance.toFixed(2)} · was #${candidates.findIndex(item => item.id === doc.id) + 1}`),
          movementPlot(candidates, reranked));
      } else if (mode === 'filtering') {
        const eligible = doc => doc.group === state.group;
        const selected = state.filter === 'during' ? sem.filter(eligible).slice(0, state.k) : sem.slice(0, state.k).filter(eligible);
        panels.append(results('All candidates', sem.slice(0, state.k), semanticMetric),
          results(`Eligible results · ${selected.length} of ${state.k}`, selected, semanticMetric));
      }
    };
    controls.append(selectControl('Example collection', scenarios.map((s, i) => [String(i), s.name]), '0', value => {
      state.scenario = Number(value);
      if (groupControl) {
        const select = groupControl.querySelector('select');
        const groups = [...new Set(scenarios[state.scenario].docs.map(doc => doc[2]))];
        select.replaceChildren(...groups.map(group => {
          const option = element('option', '', group); option.value = group; return option;
        }));
        state.group = defaultGroup(scenarios[state.scenario]);
        select.value = state.group;
      }
      redraw();
    }));
    controls.append(selectControl(mode === 'reranking' ? 'Candidate pool' : 'Top k', [2, 3, 4, 5, 6].map(k => [String(k), String(k)]), '3', value => {
      state.k = Number(value); redraw();
    }));
    let groupControl;
    if (mode === 'filtering') {
      const groups = [...new Set(scenarios[0].docs.map(doc => doc[2]))];
      state.group = defaultGroup(scenarios[0]);
      groupControl = selectControl('Eligible group', groups.map(group => [group, group]), state.group, value => { state.group = value; redraw(); });
      controls.append(groupControl, selectControl('Filter timing', [['during', 'Within retrieval'], ['after', 'After top k']], 'during', value => {
        state.filter = value; redraw();
      }));
    }
    root.append(controls, query, source, panels, foot);
    redraw();
  }
  const questions = [
    ['A viewer asks for a film about someone surviving alone on another planet.', 'Semantic search', 'Embeddings can match paraphrases of a movie description.'],
    ['A transit user searches for the exact route number 24.', 'Keyword search', 'Lexical matching helps preserve exact identifiers.'],
    ['An AWS user asks about RAG evaluation and names a specific Lens practice.', 'Hybrid search', 'Combine lexical and semantic candidates.'],
    ['The correct Generative AI Lens passage is retrieved but ranked fifth.', 'Reranking', 'A relevance model can reorder the candidate set.'],
    ['Only documents belonging to the signed-in tenant may be returned.', 'Filtering', 'Use trusted identity and enforce access controls with an eligibility filter.'],
    ['A transit search returns one bus result after post-filtering five candidates.', 'Filtering', 'Apply eligibility within supported retrieval and check how many eligible documents exist.']
  ];
  function setupPractice(root) {
    let index = 0;
    const question = element('p', 'demo-query');
    const answers = element('div', 'practice-answer');
    const feedback = element('div', 'practice-feedback');
    feedback.setAttribute('aria-live', 'polite');
    const next = element('button', 'practice-select', 'Next scenario');
    next.type = 'button';
    function show() {
      const [prompt, correct, explanation] = questions[index];
      question.textContent = `${index + 1} / ${questions.length} · ${prompt}`;
      answers.replaceChildren();
      feedback.textContent = '';
      next.hidden = true;
      for (const option of ['Semantic search', 'Keyword search', 'Hybrid search', 'Reranking', 'Filtering']) {
        const button = element('button', '', option);
        button.type = 'button';
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => {
          for (const child of answers.children) child.setAttribute('aria-pressed', String(child === button));
          feedback.textContent = option === correct ? `Correct. ${explanation}` : 'Try again. Identify whether the issue is matching, ranking or eligibility.';
          next.hidden = option !== correct;
        });
        answers.append(button);
      }
    }
    next.addEventListener('click', () => { index = (index + 1) % questions.length; show(); });
    root.append(question, answers, feedback, next);
    show();
  }
  for (const root of document.querySelectorAll('.search-demo')) {
    if (root.dataset.mode === 'practice') setupPractice(root);
    else setupDemo(root);
  }
  const tabIcons = {
    semantic: '<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3"/><path d="m15 15 6 6"/>',
    keyword: '<path d="M4 6h16M4 12h10M4 18h13"/><path d="m17 10 3 2-3 2"/>',
    hybrid: '<path d="M3 5h5l8 7h5m-4-3 4 3-4 3M3 19h5l8-7"/>',
    reranking: '<path d="M7 3v17m-3-3 3 3 3-3M17 21V4m-3 3 3-3 3 3"/>',
    filtering: '<path d="M3 4h18l-7 8v7l-4 2v-9z"/>',
    'exam-practice': '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="m8 11 3 3 5-6"/>'
  };
  for (const [id, markup] of Object.entries(tabIcons)) {
    const tab = document.querySelector(`.section-tabs button[aria-controls="${id}"]`);
    if (!tab) continue;
    tab.querySelector('.guide-icon')?.remove();
    const icon = svg('svg', { viewBox: '0 0 24 24', class: 'guide-icon', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    icon.innerHTML = markup;
    tab.prepend(icon);
  }
})();
