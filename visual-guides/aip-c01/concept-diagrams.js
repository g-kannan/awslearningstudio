(() => {
  const flows = {
    'search-strategies': [
      ['Keyword search', 'Query: E42', 'Tokenize terms', 'Search inverted index', 'Rank exact matches'],
      ['Semantic search', 'Query: login failure', 'Embed query', 'Compare document vectors', 'Rank similar meanings'],
      ['Hybrid search', 'Same query', 'Keyword + vector searches', 'Combine ranked lists', 'Return top passages']
    ],
    'embedding-dimensions': [
      ['Full vector', 'Source text', 'Embedding model', '1,024 numeric values', 'Store in vector index'],
      ['Reduced vector', 'Source text', 'Supported reduction', '256 numeric values', 'Store less data; test recall']
    ],
    'opensearch-indexing-and-tuning': [
      ['Vector retrieval', 'Query text', 'Create query vector', 'Search k-NN index', 'Return nearest documents'],
      ['Tenant filtering', 'Query + tenant ID', 'Create query vector', 'Apply supported k-NN filter', 'Return tenant matches']
    ],
    'knowledge-bases-and-rag': [
      ['Ingestion', 'Source files', 'Parse documents', 'Chunk + embed', 'Store vectors + metadata'],
      ['Answering', 'User question', 'Embed query', 'Retrieve relevant chunks', 'Generate grounded answer']
    ],
    'chunking-strategies': [
      ['Fixed-size', 'Document text', 'Tokenize text', 'Split at token limit', 'Store chunks with overlap if configured'],
      ['Semantic', 'Document text', 'Group related sentences', 'Detect meaning boundaries', 'Store topic-based chunks'],
      ['Hierarchical', 'Document text', 'Create parent chunks', 'Index smaller child chunks', 'Retrieve children; return parents']
    ],
    'document-processing-and-ingestion': [
      ['Text PDF', 'PDF file', 'Extract text', 'Preserve structure', 'Send to chunker'],
      ['Scanned PDF', 'Page images', 'Run OCR or parser', 'Reconstruct text + layout', 'Send to chunker']
    ],
    'api-gateway': [
      ['HTTP API', 'Client request', 'API Gateway route', 'Invoke integration', 'Return HTTP response'],
      ['WebSocket API', 'Connect client', 'Maintain connection', 'Route message', 'Send reply to connection']
    ],
    'step-functions': [
      ['Standard workflow', 'Start execution', 'Run task state', 'Persist state + transition', 'Record execution result'],
      ['Express workflow', 'Start execution', 'Run short state transitions', 'Handle errors or retries', 'Return or log result']
    ],
    'api-networking-and-workflows': [
      ['Private backend', 'Client request', 'API Gateway route', 'VPC link', 'Private backend'],
      ['Workflow', 'API request', 'Start state machine', 'Run task and choice states', 'Track execution']
    ],
    'converse-vs-invoke': [
      ['Converse', 'Messages + config', 'Converse API', 'Model adapter', 'Normalized message response'],
      ['InvokeModel', 'Model-specific JSON', 'InvokeModel API', 'Selected model', 'Model-specific response']
    ],
    'agentcore-and-tool-integration': [
      ['Agent execution', 'User request', 'AgentCore Runtime', 'Agent + foundation model', 'Return agent response'],
      ['Tool access', 'Agent requests tool', 'Gateway receives call', 'Authorize tool access', 'Return tool result to agent']
    ],
    'nova-models': [
      ['Text generation', 'Text prompt', 'Nova model', 'Generate tokens', 'Return text response'],
      ['Embedding search', 'Text or supported media', 'Embedding model', 'Produce vector', 'Compare with indexed vectors']
    ],
    'inference-parameters': [
      ['Lower temperature', 'Next-token scores', 'Divide by lower temperature', 'Sharper probabilities', 'More predictable sampling'],
      ['Higher temperature', 'Next-token scores', 'Divide by higher temperature', 'Flatter probabilities', 'More varied sampling']
    ],
    'inference-delivery-and-capacity': [
      ['Synchronous', 'Client request', 'Inference endpoint', 'Run model', 'Return response immediately'],
      ['Asynchronous', 'Submit input location', 'Queue inference request', 'Run model in background', 'Read output from S3']
    ],
    'model-hosting-and-release': [
      ['Production variants', 'Endpoint request', 'Route by weight 90:10', 'Model A or Model B', 'Selected model answers user'],
      ['Shadow variant', 'Endpoint request', 'Copy request to shadow', 'Production + shadow run', 'Production answers; shadow logged']
    ],
    'foundation-model-customization': [
      ['Retrieval', 'User question', 'Find relevant documents', 'Add context to prompt', 'Unchanged model answers'],
      ['Fine-tuning', 'Training examples', 'Prepare training data', 'Update model parameters', 'Deploy customized model']
    ],
    'sagemaker-inference-optimization': [
      ['Original weights', 'Model weights', 'Load original precision', 'Run inference', 'Measure memory + latency'],
      ['Quantized weights', 'Model weights', 'Convert to lower precision', 'Run optimized inference', 'Compare speed + quality']
    ],
    'iam-policies-and-scp': [
      ['Permission evaluation', 'Principal + action', 'Check identity and resource policies', 'Check applicable limits', 'Allow only if authorized'],
      ['SCP restriction', 'Same request', 'Check organization SCPs', 'Action outside boundary', 'Request denied']
    ],
    'cognito-vs-identity-center': [
      ['Customer app', 'App user signs in', 'Cognito user pool', 'Issue application tokens', 'App validates tokens'],
      ['Workforce access', 'Employee signs in', 'IAM Identity Center', 'Check account assignment', 'Access assigned AWS account']
    ],
    'bedrock-guardrails': [
      ['Input assessment', 'User prompt', 'Evaluate configured policies', 'Allow or block input', 'Allowed prompt reaches model'],
      ['Output assessment', 'Model response', 'Evaluate configured policies', 'Allow, redact or block', 'Return permitted response']
    ],
    'evaluation-and-observability': [
      ['Retrieval evaluation', 'Question + expected evidence', 'Retrieve passages', 'Compare with evidence', 'Measure retrieval quality'],
      ['Generation evaluation', 'Answer + context', 'Check supporting evidence', 'Score correctness + grounding', 'Apply release criteria']
    ],
    'cloudfront-and-api-gateway': [
      ['Cache hit', 'Viewer request', 'CloudFront edge', 'Find cached response', 'Return to viewer'],
      ['Cache miss', 'Viewer request', 'CloudFront edge', 'Forward to API Gateway', 'Origin integration responds']
    ]
  };
  const id = decodeURIComponent(location.pathname.split('/').pop()).replace(/\.html$/, '');
  const paths = flows[id];
  const main = document.querySelector('main');
  if (!paths || !main) return;
  const section = document.createElement('section');
  section.className = 'concept-diagram';
  section.setAttribute('aria-labelledby', 'concept-diagram-title');
  const heading = document.createElement('h2');
  heading.id = 'concept-diagram-title';
  heading.textContent = 'How it works';
  section.append(heading);
  const ns = 'http://www.w3.org/2000/svg';
  const svgElement = (tag, attributes, content) => {
    const el = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    if (content !== undefined) el.textContent = content;
    return el;
  };
  const box = (svg, x, y, label, kind) => {
    const group = svgElement('g', { class: 'flow-box ' + kind });
    group.append(svgElement('rect', { x, y, width: 190, height: 72, rx: 10 }));
    const words = label.split(' ');
    const lines = [''];
    for (const word of words) {
      const last = lines.length - 1;
      if (lines[last] && (lines[last] + ' ' + word).length > 22) lines.push(word);
      else lines[last] += (lines[last] ? ' ' : '') + word;
    }
    const text = svgElement('text', { x: x + 95, y: y + 36 - (lines.length - 1) * 9, 'text-anchor': 'middle' });
    lines.forEach((line, index) => text.append(svgElement('tspan', { x: x + 95, dy: index ? 18 : 0 }, line)));
    group.append(text);
    svg.append(group);
  };
  let diagramNumber = 0;
  const arrow = (svg, d) => svg.append(svgElement('path', { d, class: 'flow-arrow', 'marker-end': 'url(#' + svg.dataset.arrow + ')' }));
  const makeSvg = (label, height) => {
    const svg = svgElement('svg', { viewBox: '0 0 930 ' + height, role: 'img', 'aria-label': label });
    const defs = svgElement('defs', {});
    svg.dataset.arrow = 'concept-arrow-' + (++diagramNumber);
    const marker = svgElement('marker', { id: svg.dataset.arrow, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    marker.append(svgElement('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'flow-arrowhead' }));
    defs.append(marker);
    svg.append(defs);
    return svg;
  };
  for (const [label, ...steps] of paths) {
    const lane = document.createElement('div');
    lane.className = 'concept-lane';
    const title = document.createElement('h3');
    title.textContent = label;
    const flow = document.createElement('div');
    flow.className = 'concept-svg-wrap';
    let svg;
    if (id === 'chunking-strategies' && label === 'Hierarchical') {
      svg = makeSvg('A document is split into parent chunks and smaller child chunks. Search matches children and returns their parent context.', 210);
      box(svg, 10, 69, 'Document', 'input');
      box(svg, 250, 12, 'Parent chunk 1', 'process');
      box(svg, 250, 126, 'Parent chunk 2', 'process');
      arrow(svg, 'M200 105 H225 V48 H250');
      arrow(svg, 'M200 105 H225 V162 H250');
      box(svg, 490, 12, 'Child chunks 1A, 1B', 'process');
      box(svg, 490, 126, 'Child chunks 2A, 2B', 'process');
      arrow(svg, 'M440 48 H490');
      arrow(svg, 'M440 162 H490');
      box(svg, 730, 69, 'Match child; return parent context', 'result');
      arrow(svg, 'M680 48 H705 V105 H730');
      arrow(svg, 'M680 162 H705 V105 H730');
    } else if (id === 'search-strategies' && label === 'Hybrid search') {
      svg = makeSvg('The query runs through keyword and semantic search in parallel. Their ranked results are combined into top passages.', 210);
      box(svg, 10, 69, 'User query', 'input');
      box(svg, 250, 12, 'Keyword search', 'process');
      box(svg, 250, 126, 'Vector search', 'process');
      arrow(svg, 'M200 105 H225 V48 H250');
      arrow(svg, 'M200 105 H225 V162 H250');
      box(svg, 490, 69, 'Combine ranked lists', 'process');
      arrow(svg, 'M440 48 H465 V105 H490');
      arrow(svg, 'M440 162 H465 V105 H490');
      box(svg, 730, 69, 'Top passages', 'result');
      arrow(svg, 'M680 105 H730');
    } else if (id === 'model-hosting-and-release') {
      const shadow = label === 'Shadow variant';
      svg = makeSvg(shadow
        ? 'Each request goes to production and a shadow copy. Only production responds to the user.'
        : 'Requests are routed by weight to model A or B. Either model can respond to the user.', 210);
      box(svg, 10, 69, 'Endpoint request', 'input');
      box(svg, 250, 69, shadow ? 'Copy request' : 'Route by weight', 'process');
      arrow(svg, 'M200 105 H250');
      box(svg, 490, 12, shadow ? 'Production model' : 'Model A · 90%', 'process');
      box(svg, 490, 126, shadow ? 'Shadow model' : 'Model B · 10%', 'process');
      arrow(svg, 'M440 105 H465 V48 H490');
      arrow(svg, 'M440 105 H465 V162 H490');
      box(svg, 730, 12, 'Response to user', 'result');
      box(svg, 730, 126, shadow ? 'Log output only' : 'Response to user', 'result');
      arrow(svg, 'M680 48 H730');
      arrow(svg, 'M680 162 H730');
    } else {
      svg = makeSvg(label + ': ' + steps.join(' then '), 112);
      const positions = [10, 250, 490, 730];
      steps.forEach((step, index) => {
        box(svg, positions[index], 20, step, index === 0 ? 'input' : index === 3 ? 'result' : 'process');
        if (index < steps.length - 1) arrow(svg, 'M' + (positions[index] + 190) + ' 56 H' + positions[index + 1]);
      });
    }
    flow.append(svg);
    lane.append(title, flow);
    section.append(lane);
  }
  if (id === 'document-processing-and-ingestion') {
    const textractPaths = {
      sync: ['Single-page file', 'Call Textract API', 'Caller waits', 'Receive result'],
      async: ['Document in S3', 'Start job · job ID', 'SNS or status check', 'Get paginated results']
    };
    for (const [mode, nodes] of Object.entries(textractPaths)) {
      const target = document.querySelector('[data-textract-flow="' + mode + '"]');
      if (!target) continue;
      const svg = makeSvg(mode + ': ' + nodes.join(' then '), 112);
      const positions = [10, 250, 490, 730];
      nodes.forEach((node, index) => {
        box(svg, positions[index], 20, node, index === 0 ? 'input' : index === 3 ? 'result' : 'process');
        if (index < 3) arrow(svg, 'M' + (positions[index] + 190) + ' 56 H' + positions[index + 1]);
      });
      target.append(svg);
    }
    const scenario = document.querySelector('#textract-scenario');
    const answer = document.querySelector('#textract-answer');
    const recommendations = {
      receipt: 'Sync · AnalyzeExpense returns receipt fields in the response.',
      report: 'Async · Store the PDF in S3 and use StartDocumentAnalysis or StartDocumentTextDetection, then the matching Get API.',
      form: 'Async is an option even for one page. Use a Start/Get pair when the caller can collect results later.',
      large: 'Sync exceeds the 10 MB limit. Consider async with an S3 object if the file meets async limits.'
    };
    if (scenario && answer) {
      const update = () => { answer.textContent = recommendations[scenario.value]; };
      scenario.addEventListener('change', update);
      update();
    }
  }
  main.querySelector('#concept').append(section);
})();
