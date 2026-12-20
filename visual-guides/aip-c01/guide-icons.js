(() => {
  const ns = 'http://www.w3.org/2000/svg';
  const shapes = {
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4m-6 12v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    layers: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    shield: '<path d="M12 2 21 6v6c0 5-4 8-9 10-5-2-9-5-9-10V6zM8 12l3 3 5-6"/>',
    user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2c0-7 16-7 16 0v2"/>',
    key: '<circle cx="8" cy="9" r="5"/><path d="m12 13 8 8m-4-4 3-3m-1 5 3-3"/>',
    flow: '<rect x="8" y="2" width="8" height="6" rx="1"/><path d="M12 8v5M4 16v-3h16v3"/><rect x="1" y="16" width="6" height="6" rx="1"/><rect x="17" y="16" width="6" height="6" rx="1"/>',
    api: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m9 9-3 3 3 3m6-6 3 3-3 3"/>',
    file: '<path d="M5 2h10l5 5v15H5zM15 2v6h5M8 12h9m-9 4h9"/>',
    chart: '<path d="M3 3v18h19M7 16l5-6 4 3 5-8"/>',
    sliders: '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="18" r="2" fill="currentColor"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/>',
    bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-8z"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/>',
    storage: '<path d="M3 6h18l-2 15H5zM2 3h20v3H2zM9 11h6"/>',
    network: '<circle cx="12" cy="12" r="3"/><circle cx="4" cy="4" r="2"/><circle cx="20" cy="4" r="2"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="20" r="2"/><path d="m6 6 4 4m4 4 4 4m0-12-4 4m-4 4-4 4"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><path d="m4 18 6-6 4 4 3-5 4 7"/>'
  };
  const rules = [
    [/quantiz|precision|bits|weight/, 'sliders'], [/compil|accelerator|gpu|model|inference|sagemaker/, 'chip'],
    [/speculat|latency|fast|speed|stream/, 'bolt'], [/index|database|vector|opensearch|embedding/, 'database'],
    [/search|retriev|rank|filter/, 'search'], [/permission|iam|scp|guardrail|security|policy/, 'shield'],
    [/cognito|identity|user|sign.in/, 'user'], [/token|credential|auth|key/, 'key'],
    [/workflow|step functions|retry|orchestrat|pipeline|agent/, 'flow'], [/api|invoke|converse|request|http/, 'api'],
    [/document|chunk|text|prompt|parse|ingest/, 'file'], [/evaluat|metric|observ|monitor|log/, 'chart'],
    [/cache|capacity|throttl|config|tuning|parameter/, 'sliders'], [/time|duration|wait|startup/, 'clock'],
    [/s3|storage|shard|load|bucket/, 'storage'], [/network|vpc|private|connect/, 'network'],
    [/image|video|vision|multimodal/, 'image'], [/accept|validate|result|deploy|ready/, 'check']
  ];
  function iconFor(label) {
    return rules.find(([pattern]) => pattern.test(label.toLowerCase()))?.[1] || 'layers';
  }
  function icon(name) {
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'guide-icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML = shapes[name];
    return svg;
  }
  const illustrations = {
    'Quantization': [
      '<path d="M3 5h3v18H3zm6 0h3v18H9zm6 0h3v18h-3zm6 0h3v18h-3zm6 0h3v18h-3z" fill="currentColor"/>',
      '<path d="M3 5h6v18H3zm10 0h6v18h-6zm10 0h6v18h-6z" fill="currentColor"/>',
      '<rect x="3" y="4" width="26" height="20" rx="3"/><path d="M8 9h16M8 14h16M8 19h9"/>'
    ],
    'Compilation': [
      '<path d="m3 7 7-4 7 4v8l-7 5-7-5zm14 0 8-4 4 4v8l-12 5"/><path d="M10 3v17m-7-13 7 5 7-5"/>',
      '<rect x="7" y="5" width="18" height="18" rx="3"/><path d="M11 2v3m10-3v3m-10 18v3m10-3v3M4 10h3m-3 8h3m18-8h3m-3 8h3"/>',
      '<rect x="4" y="4" width="24" height="20" rx="3"/><path d="m11 9 10 5-10 5z" fill="currentColor"/>'
    ],
    'Speculative': [
      '<path d="M3 8h6v12H3zm10 0h6v12h-6zm10 0h6v12h-6z"/>',
      '<path d="M3 6h26M3 14h26M3 22h26"/><circle cx="9" cy="6" r="3" fill="currentColor"/><circle cx="18" cy="14" r="3" fill="currentColor"/><circle cx="24" cy="22" r="3" fill="currentColor"/>',
      '<circle cx="16" cy="14" r="11"/><path d="m9 14 5 5 9-11"/>'
    ],
    'Fast model loading': [
      '<path d="M3 4h7v20H3zm10 0h7v20h-7zm10 0h6v20h-6z"/>',
      '<path d="M3 6h13m-13 8h13m-13 8h13m-4-19 4 3-4 3m0 2 4 3-4 3m0 2 4 3-4 3"/><rect x="20" y="3" width="9" height="23" rx="2"/>',
      '<rect x="3" y="3" width="26" height="22" rx="3"/><path d="m9 14 5 5 10-11"/>'
    ]
  };
  function diagramIcon(markup) {
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 32 28');
    svg.setAttribute('class', 'process-illustration');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML = markup;
    return svg;
  }
  function decorate() {
    for (const card of document.querySelectorAll('.visual-card')) {
      const title = card.querySelector('h3')?.textContent || '';
      const key = Object.keys(illustrations).find(name => title.startsWith(name));
      if (!key) continue;
      card.querySelectorAll('.visual-steps li').forEach((step, index) => {
        if (!step.querySelector('.process-illustration') && illustrations[key][index]) {
          step.prepend(diagramIcon(illustrations[key][index]));
        }
      });
    }
    const targets = document.querySelectorAll('.section-tabs button, .visual-steps li, .flow li, .tabs button, .field-buttons button');
    for (const target of targets) {
      if (target.querySelector(':scope > .process-illustration')) continue;
      if (target.querySelector(':scope > .guide-icon')) continue;
      const label = target.querySelector('strong')?.textContent || target.textContent;
      target.prepend(icon(iconFor(label)));
    }
  }
  decorate();
  const observer = new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 && !node.classList.contains('guide-icon')))) decorate();
  });
  observer.observe(document.querySelector('main'), {childList: true, subtree: true});
})();
