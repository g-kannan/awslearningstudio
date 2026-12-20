(() => {
  // Each branch pairs a requirement with an observable result and a common distractor.
  const lessons = {
    'search-strategies': [
      'Like a librarian, match the call number, the subject, or both.',
      'How do I fix error P-17? Compare the same three manual pages.',
      ['Match the exact code', 'Keyword', 'P-17 index|P-17 repair|Pump recovery', 'Semantic similarity can miss a rare code.'],
      ['Find paraphrases', 'Semantic', 'Pump recovery|P-17 repair|P-17 index', 'Exact words can miss recovery instructions.'],
      ['Use both signals', 'Hybrid', 'P-17 repair|P-17 index|Pump recovery', 'A filter alone cannot combine relevance scores.'],
      ['Promote the best candidate', 'Reranking', 'P-17 repair|Pump recovery|P-17 index', 'Reranking cannot recover an absent page.'],
      ['Keep only Model X pages', 'Filtering', 'P-17 repair|Pump recovery', 'Ranking alone could still return the Model Y index.']
    ],
    'chunking-strategies': [
      'Like cutting study cards, keep each clue close to its explanation.',
      'Model X manual • P-17 / stop pump / inspect seal / restart',
      ['Keep a fixed window', 'Fixed size', 'P-17 · stop pump|inspect seal · restart', 'A hard cut can separate a symptom from its fix.'],
      ['Preserve the boundary phrase', 'Overlap', 'P-17 · stop pump|stop pump · inspect seal|inspect seal · restart', 'Overlap repeats text and increases index size.'],
      ['Split on topic changes', 'Semantic', 'P-17 · stop pump · inspect seal|restart', 'A token count alone cannot detect topic changes.'],
      ['Find a detail, return its section', 'Hierarchical', 'Child match · inspect seal|Parent · P-17 → stop pump → inspect seal → restart', 'Overlap alone does not link children to parents.']
    ],
    'embedding-dimensions': [
      'Like coordinates on a map, each vector describes a location. More coordinates take more space.',
      'One million manual passages • float32 payload only • same price per GB',
      ['Keep the baseline', '1,024 dimensions', '4.096 GB · 100% storage cost|Record recall on P-17 queries', 'More dimensions do not guarantee better retrieval.'],
      ['Cut storage by 75%', '256 dimensions', '1.024 GB · 25% storage cost|Retest recall before switching', 'Use supported dimensions. Index overhead and compute can change the bill.']
    ],
    'knowledge-bases-and-rag': [
      'An open-book exam has two jobs. Prepare the book, then find evidence before answering.',
      'Model X • How do I fix P-17? Follow the first missing fact.',
      ['The table is missing from the index', 'Ingestion', 'Manual → extract table → chunk → embed → index', 'A reranker cannot restore a missing table.'],
      ['The indexed page is absent from context', 'Retrieval', 'Query → same index → P-17 page → inspect seal', 'Changing temperature cannot fetch the missing page.'],
      ['Evidence is correct but the answer invents torque', 'Grounding', 'P-17 page → compare answer → flag unsupported torque', 'Increasing retrieval depth may add noise.']
    ],
    'opensearch-indexing-and-tuning': [
      'A graph index is a network of shortcuts. Exploring more routes costs time.',
      'Find the P-17 page in the same HNSW index.',
      ['Missed neighbors at query time', 'Raise ef_search', 'Visit more candidates → test recall and latency', 'Rebuilding with higher M changes index memory too.'],
      ['Need more graph links', 'Raise M at build time', 'More links → larger index → measure recall', 'Query breadth cannot add permanent links.']
    ],
    'document-processing-and-ingestion': [
      'Like a service desk, return a small result now or issue a ticket for a long job.',
      'Extract the Model X maintenance table.',
      ['One supported page, immediate response', 'Synchronous analysis', 'Page → AnalyzeDocument → table cells', 'Text detection alone loses table structure.'],
      ['Full multipage manual', 'Asynchronous analysis', 'S3 → StartDocumentAnalysis → job ID → GetDocumentAnalysis', 'A synchronous call cannot process the full multipage PDF.']
    ],
    'api-gateway': [
      'A front desk checks the visitor before forwarding the request.',
      'GET /manuals/P-17 • follow the bearer token.',
      ['Valid JWT and required scope', 'HTTP API JWT authorizer', 'Client → validate token → route to integration → manual', 'An API key alone does not establish identity.'],
      ['Expired JWT', 'Reject at the gateway', 'Client → token validation fails → 401 → backend skipped', 'A backend retry cannot refresh the token.']
    ],
    'step-functions': [
      'A checklist records where a job stopped and which step to repeat.',
      'Extract the P-17 manual. The first task times out.',
      ['Temporary timeout', 'Retry', 'Start|Extract failed|Wait|Extract again|Save', 'Catching immediately skips the retry opportunity.'],
      ['Retries exhausted', 'Catch', 'Start|Extract failed|Retry failed|Send for review', 'More retries can delay human intervention.']
    ],
    'api-networking-and-workflows': [
      'Separate the route to a building from the work performed inside it.',
      'A maintenance app submits a repair request.',
      ['Reach a private load balancer', 'VPC link', 'API Gateway → VPC link → internal load balancer', 'A state machine alone provides no network route.'],
      ['Coordinate approval and repair', 'Step Functions', 'Start execution → approval → schedule repair', 'A VPC link cannot coordinate task state.']
    ],
    'converse-vs-invoke': [
      'Choose a common order form or the native form supplied by the model.',
      'Send the same P-17 question to a supported model.',
      ['Switch chat models easily', 'Converse', 'Messages → common interface → normalized reply', 'Native payloads may require different parsers.'],
      ['Require the native request contract', 'InvokeModel', 'Model JSON → invoke → native response', 'Converse supports extra fields but keeps its message contract.']
    ],
    'agentcore-and-tool-integration': [
      'The agent is a dispatcher. A tool performs the selected job.',
      'Check the stock of seal P-17.',
      ['Host the agent', 'Runtime', 'Receive request|Choose inventory tool|Call tool|Summarize stock', 'A gateway alone does not run the decision loop.'],
      ['Expose an inventory operation', 'Gateway', 'Tool call|Check authorization|Invoke inventory API|Return 3 seals', 'Hosting the agent alone does not expose the inventory API.']
    ],
    'nova-models': [
      'Choose the tool by the output you need, like choosing a writer or a cataloguer.',
      'Process the P-17 manual.',
      ['Write a summary', 'Text generation', 'Manual → generative model → repair summary', 'An embedding is a vector, not a written answer.'],
      ['Build a similarity index', 'Embeddings', 'Manual → embedding model → searchable vectors', 'A summary alone supplies no vector coordinates.']
    ],
    'inference-parameters': [
      'Temperature changes the odds in a draw. The output budget limits how many draws fit.',
      'Complete “Inspect the …” • illustrative next-token probabilities',
      ['Prefer the likely token', 'Lower temperature', 'seal 80%|valve 15%|pump 5%', 'A larger output budget does not sharpen probabilities.'],
      ['Encourage variety', 'Higher temperature', 'seal 50%|valve 30%|pump 20%', 'Higher temperature still allows the most likely token.'],
      ['Answer ends at the token limit', 'Increase max tokens', 'Inspect the seal … → Inspect the seal before restart.', 'Temperature cannot extend a hard limit.']
    ],
    'inference-delivery-and-capacity': [
      'Choose between a live call and a queued delivery.',
      'Analyze a pump inspection image with SageMaker.',
      ['Operator waits for a prediction', 'Real-time inference', 'Image → endpoint → response on the same call', 'A queue adds a separate collection step.'],
      ['Large input, delayed result acceptable', 'Asynchronous inference', 'S3 input → queue → inference → S3 result', 'A live connection can time out on long jobs.']
    ],
    'model-hosting-and-release': [
      'A trial release can serve real customers or observe from the sidelines.',
      'Compare versions A and B on 100 requests. Counts are illustrative.',
      ['Give B a small share', 'Weighted variants', 'A 90%|B 10%', 'Shadow outputs never reach users.'],
      ['Compare B without serving it', 'Shadow testing', 'A serves 100%|B copies 100%', 'Weighted routing would expose users to B.'],
      ['Expand after checks pass', 'Shift weights', 'A 50%|B 50%', 'Equal weights target a split, not exact counts.']
    ],
    'foundation-model-customization': [
      'Give a technician instructions, a reference book, worked examples or deeper domain training.',
      'Improve answers from a maintenance assistant.',
      ['Clarify the task', 'Prompt engineering', 'Add “List three checks” → inspect output', 'Training may be unnecessary for a simple instruction.'],
      ['Use changing private manuals', 'RAG', 'Retrieve latest page → include evidence', 'Training can leave facts stale.'],
      ['Learn a consistent response pattern', 'Fine-tuning', 'Labeled repairs → update weights → test format', 'Retrieval alone does not train behavior.'],
      ['Learn domain language from raw text', 'Continued pre-training', 'Unlabeled manuals → train supported model → evaluate', 'Supervised tuning typically needs example outputs.']
    ],
    'sagemaker-inference-optimization': [
      'Like rounding measurements, lower precision saves space but can change the result.',
      'Serve the same one-billion-parameter model. Weight payload only.',
      ['Measure a baseline', 'FP16', '2 GB → record latency and quality', 'Weight size excludes activations and runtime overhead.'],
      ['Reduce weight memory', 'INT8 quantization', '1 GB → retest latency and quality', 'Half the bytes does not guarantee twice the speed.']
    ],
    'iam-policies-and-scp': [
      'A badge grants access within a building’s rules. An explicit prohibition wins.',
      'Member account role • identity grant only • applicable SCPs • no other limits',
      ['Both permit the read', 'Allow', 'Identity grants read ∩ SCP permits read → read', 'The SCP alone grants nothing.'],
      ['SCP excludes the read', 'Implicit deny', 'Identity grants read ∩ SCP permits write only → ∅', 'An identity allow cannot exceed the SCP ceiling.'],
      ['Explicit deny applies', 'Explicit deny', 'Identity grants read ∩ SCP permits read → deny overrides', 'Another allow cannot cancel an explicit deny.']
    ],
    'cognito-vs-identity-center': [
      'A customer login and a staff badge open different doors.',
      'Two people need access to the repair service.',
      ['Maya, a customer, opens the app', 'Cognito user pool', 'Maya → sign in → app tokens → repair history', 'Workforce account assignments do not provide this customer login.'],
      ['Lee, an engineer, opens an AWS account', 'IAM Identity Center', 'Lee → access portal → permission set → AWS console', 'A user pool token alone grants no console role.']
    ],
    'bedrock-guardrails': [
      'Check the message at both doors, before generation and before delivery.',
      'A support bot has a denied topic and an email masking rule.',
      ['Prompt asks for a prohibited topic', 'Input check', 'Prompt → topic matched → blocked before generation', 'Output checks come too late to prevent generation.'],
      ['Reply contains a private email', 'Output check', 'Allowed input → model → a@example.org → {EMAIL}', 'Input checks cannot see newly generated text.']
    ],
    'evaluation-and-observability': [
      'Trace a bad answer like a faulty repair. Find the first failed check.',
      'The bot claims P-17 requires 60 Nm. The manual gives no torque.',
      ['Wrong page in context', 'Retrieval evaluation', 'Query → unrelated page → compare against expected page', 'Rewriting the answer cannot supply missing evidence.'],
      ['Right page, invented value', 'Grounding evaluation', 'P-17 page → 60 Nm claim → unsupported', 'A high retrieval score can coexist with a false claim.']
    ],
    'cloudfront-and-api-gateway': [
      'A nearby copy saves a trip to the source when it is safe to reuse.',
      'Two readers request the same public manual through CloudFront.',
      ['Fresh matching copy', 'Cache hit', 'Viewer → edge cache → manual', 'The API integration does not run on this hit.'],
      ['No matching copy', 'Cache miss', 'Viewer → edge → API Gateway → backend', 'A miss can populate the cache if the response is cacheable.']
    ]
  };
  const id = location.pathname.split('/').pop().replace(/\.html$/, '');
  const [summary, scenario, ...choices] = lessons[id];
  const concept = document.querySelector('#concept');
  const decision = document.querySelector('#decision');
  const diagram = concept.querySelector('.concept-diagram');
  const element = (tag, text, parent) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  function controls(parent, labels, select) {
    const bar = element('div', '', parent);
    bar.className = 'lesson-options';
    labels.forEach((label, i) => {
      const button = element('button', label, bar);
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        for (const item of bar.children) item.setAttribute('aria-pressed', item === button);
        select(i);
      };
    });
    return bar;
  }
  const example = element('div', '', concept);
  diagram.before(example);
  example.className = 'lesson-example';
  element('strong', summary, example);
  element('p', scenario, example);
  const output = document.createElement('div');
  output.className = 'lesson-result';
  output.setAttribute('aria-live', 'polite');
  const ranks = new Map();
  const toggles = controls(example, choices.map(c => c[1]), i => {
    const [need, , result, caution] = choices[i];
    output.replaceChildren();
    element('strong', need, output);
    const list = element('ol', '', output);
    result.split('|').forEach((value, index) => {
      const item = element('li', value, list);
      const percent = value.match(/(\d+)%$/);
      if (percent) item.style.setProperty('--share', percent[1] + '%');
      if (id === 'search-strategies') {
        const prior = ranks.get(value);
        if (prior !== undefined && prior !== index) {
          element('small', prior > index ? ' ↑ from ' + (prior + 1) : ' ↓ from ' + (prior + 1), item);
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
            item.animate([{transform: 'translateY(' + (prior - index) * 32 + 'px)'}, {transform:'none'}], 350);
        }
        ranks.set(value, index);
      }
      if (id === 'chunking-strategies' && i === 1) {
        item.replaceChildren();
        value.split(' · ').forEach((part, j) => {
          if (j) item.append(' · ');
          element(['stop pump','inspect seal'].includes(part) ? 'mark' : 'span', part, item);
        });
      }
    });
    if (id === 'inference-parameters' && i < 2) {
      const sample = element('button', 'Sample a token', output);
      sample.type = 'button';
      const sentence = element('strong', '', output);
      sample.onclick = () => {
        let draw = Math.random() * 100;
        for (const row of list.children) {
          draw -= parseFloat(row.style.getPropertyValue('--share'));
          if (draw < 0) {
            sentence.textContent = ' Inspect the ' + row.textContent.split(' ')[0] + '.';
            break;
          }
        }
      };
      sample.click();
    }
    if (id === 'iam-policies-and-scp') {
      const sets = element('div', '', output);
      sets.className = 'lesson-sets';
      element('span', 'Identity', sets);
      element('strong', ['Read','∅','Denied'][i], sets);
      element('span', 'SCP', sets);
    }
    if (['step-functions','agentcore-and-tool-integration'].includes(id) &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      [...list.children].forEach((row,n) => row.animate(
        [{opacity:0.45}, {opacity:1}], {delay:n*450,duration:450,fill:'backwards'}));
    }
    element('p', caution, output);
  });
  example.append(output);
  toggles.firstChild.click();
  element('p', scenario, decision);
  element('h3', 'Which requirement matters most?', decision);
  const answer = document.createElement('div');
  answer.className = 'lesson-result';
  answer.setAttribute('aria-live', 'polite');
  controls(decision, choices.map(c => c[0]), i => {
    const [,name,result,why] = choices[i];
    answer.replaceChildren();
    element('strong', name, answer);
    element('p', result.replaceAll('|', ' • '), answer);
    element('p', why, answer);
    toggles.children[i].click();
  });
  answer.textContent = 'Choose a requirement to trace the outcome.';
  decision.append(answer);
  element('h3', 'Exam clues', decision);
  const wrap = element('div', '', decision);
  wrap.className = 'table-wrap';
  const table = element('table', '', wrap);
  const head = table.createTHead().insertRow();
  for (const title of ['Clue', 'Consider', 'Watch for']) element('th', title, head);
  const body = table.createTBody();
  for (const [clue,name,,why] of choices) {
    const row = body.insertRow();
    element('th', clue, row).scope = 'row';
    element('td', name, row);
    element('td', why, row);
  }

  // Each case uses the diagram's node order, including separate branches.
  // [observations, diagnostic question, correct node index, explanation]
  const cases = {
    'Agent execution': [
      ['“Do we have four P-17 seals?” The request gives a part number and quantity. Current stock is still unknown.',
       'Runtime starts the agent code for this session. The agent receives the question and a list of tools it can call.',
       'The model asks for lookupStock("P-17"). The agent runs the tool, receives 3 and compares it with the requested 4.',
       '“We have three P-17 seals. We need one more.” The count comes from inventory. The shortfall comes from the comparison.'],
      'The agent starts and sees both lookupStock and lookupPrice. It calls lookupPrice and replies with a dollar amount. Where would you investigate first?', 2,
      'The request reached the running agent. It chose the wrong tool before any stock lookup occurred. Check the tool descriptions and selection instructions.'],
    'Tool access': [
      ['The agent sends lookupStock with part number P-17. It needs a read operation, with no change to inventory.',
       'Gateway maps the requested tool to the inventory operation. A tool name must resolve to a configured target.',
       'The caller may read inventory but cannot place orders. This lookup can proceed without write access.',
       'Inventory returns 3 available units. The agent can now compare that value with the four requested.'],
      'The tool name resolves. The caller has no inventory read permission and the backend receives no request. Which check stopped it?', 2,
      'Check the caller’s authorization for the read operation. Retrying the same request with the same permissions will still fail.'],
    'Keyword search': [
      ['“E42” is the literal error code printed on the pump.', 'The analyzer normalizes E42 to e42. Indexing and querying must produce compatible terms.', 'The entry for e42 points to pages 3 and 8. Other pages drop out.', 'Page 8 ranks first because the error code is prominent in its title.'],
      'The document stores e42 as one term, but the query becomes e and 42. Where did the mismatch start?',1,'Compare analyzer output on both sides before changing ranking weights.'],
    'Semantic search': [
      ['“Login failure” should also find “cannot sign in”.', 'The encoder maps the query into the same vector space as the manual.', 'The sign-in page scores 0.91 and the billing page 0.18 in this example.', 'The sign-in page wins despite sharing no exact phrase.'],
      'A model change left old document vectors in place. Which stage now creates incompatible query coordinates?',1,'Use the same compatible encoder for both sides or re-embed the corpus. Equal dimensions alone are insufficient.'],
    'Hybrid search': [
      ['“E42 login failure” contains a precise code and a symptom.', 'The code index wins on exact terms. The repair page is second.', 'The repair page leads on meaning because it explains sign-in problems.', 'Fusion rewards the repair page for appearing near the top of both lists.', 'The assistant gets repair instructions ahead of the code glossary.'],
      'Both lists contain the repair page near the top. After merging, only keyword scores seem to matter. Where should you check weights?',3,'Inspect score normalization and fusion before changing either retriever.'],
    'Full vector': [
      ['One million passages each need a searchable representation.', 'Use a configuration that emits 1,024 float32 values per passage.', '1,024 × 4 bytes gives 4,096 bytes per passage.', 'One million vectors occupy 4.096 GB before metadata and index overhead.'],
      'The raw payload estimate is correct but the deployed index uses more memory. Where does extra graph overhead appear?',3,'Budget separately for index structures, metadata and replicas.'],
    'Reduced vector': [
      ['Keep the same passages and evaluation questions for a fair comparison.', 'Choose a supported 256-dimensional output and regenerate vectors.', '256 × 4 bytes gives 1,024 bytes per passage.', 'The payload drops to 1.024 GB. Compare recall on the original question set.'],
      'The new index expects 256 values but the encoder still emits 1,024. What setting needs to change?',1,'Configure compatible output dimensions for documents and queries.'],
    'Vector retrieval': [
      ['“Leaking pump” should find the seal replacement page.', 'Encode the symptom using the document encoder’s compatible query format.', 'The approximate search visits candidate neighbors within its search budget.', 'The three closest candidates go forward for review.'],
      'Exact search finds the page with the same vector. Approximate search misses it under a small candidate budget. Where should you tune recall?',2,'Try a broader candidate search and measure the latency trade-off.'],
    'Tenant filtering': [
      ['The server derives tenant X from the signed-in account.', 'Encode “seal repair” separately from the tenant constraint.', 'Restrict eligible documents to tenant X during supported filtered search.', 'Only X’s manual is returned even if Y’s is more similar.'],
      'The server supplies X correctly. The query runs without a tenant predicate. Which stage lost the constraint?',2,'Inspect the filter in the search request and enforce authorization independently.'],
    'Ingestion': [
      ['The Model X PDF contains the P-17 row on page 8.', 'Extraction should retain “P-17 → inspect seal” as a pair.', 'Keep the code and instruction together and encode the passage.', 'Store the vector with model X and page 8 so the answer can cite it.'],
      'The original PDF shows the row. The extracted text already lacks the instruction. Where did it disappear?',1,'Inspect table extraction before adjusting chunk size or retrieval.'],
    'Answering': [
      ['“What does P-17 mean on Model X?” provides a code and product.', 'Encode the question using a compatible embedding model.', 'Page 8 supplies “inspect seal” and gives no torque value.', 'A supported answer cites page 8 and leaves the torque unspecified.'],
      'Page 8 reaches the model intact, but the reply adds 60 Nm. Where did unsupported information enter?',3,'Check each claim against the supplied evidence. Retrieval already delivered the correct passage.'],
    'Fixed-size': [
      ['The fault code ends one sentence. The repair starts the next.', 'The tokenizer places P-17 near token 100 and its repair at token 101.', 'A 100-token window separates the two pieces of evidence.', 'A 10-token overlap repeats tokens 91–100 alongside the repair.'],
      'Both sentences survived extraction. The 100-token boundary separates them. Which operation created the split?',2,'Inspect the window size and test overlap against this boundary.'],
    'Semantic': [
      ['The page moves from seal repair to electrical testing.', 'Group adjacent sentences about removing and replacing the seal.', 'A sharp change in meaning marks the electrical section.', 'The repair query can now retrieve a focused seal passage.'],
      'Sentence groups are intact but even tiny topic shifts trigger cuts. Which stage is too sensitive?',2,'Review the breakpoint threshold with representative passages.'],
    'Hierarchical': [
      ['The manual has repair and warranty sections.', 'The repair parent contains the symptom, cause and fix.', 'The warranty parent contains dates and exclusions.', 'Child 1A contains P-17. Child 1B explains the repair.', 'Child 2A contains coverage dates. Child 2B lists exclusions.', 'Matching 1A returns the repair parent so the reader also sees the fix in 1B.'],
      'Search correctly finds 1A but the response contains only 1A. Where should its sibling context have been restored?',5,'Check the child-to-parent mapping and parent replacement after matching.'],
    'Text PDF': [
      ['Page 8 has selectable text and two columns.', 'Read the characters directly from the PDF text layer.', 'Pair the left-hand code with its right-hand repair instruction.', 'Pass each complete row to the splitter to preserve the association.'],
      'All characters survived but the codes and repairs are now two unrelated lists. Which stage should pair them?',2,'Preserve row and column relationships before splitting.'],
    'Scanned PDF': [
      ['The page is an image. There are no selectable characters.', 'Recognize P-17 from pixels and inspect low-confidence characters.', 'Use positions to place the recognized code beside its repair.', 'Send the reconstructed row and source page to the splitter.'],
      'The scan clearly reads P-17. The first recognized string reads P-I7. Where should you inspect confidence?',1,'Review character recognition before indexing the incorrect identifier.'],
    'HTTP API': [
      ['The app sends GET /manuals/P-17 with a bearer token.', 'The method and path select the manuals integration after access checks.', 'The function looks up P-17 and returns a page reference.', 'The caller receives HTTP 200 with page 8 in the body.'],
      'GET works. POST to the same path matches no configured method and no function runs. Where is the mismatch?',1,'Check the route key before investigating function code.'],
    'WebSocket API': [
      ['The browser opens a live repair feed.', 'The application records the connection ID for later updates.', 'A subscribe message selects the repair feed handler.', 'The handler sends progress to the stored connection ID.'],
      'The handler runs but sends the update to an old connection ID after a reconnect. Which operation needs the fresh ID?',3,'Target the current connection and retire stale IDs.'],
    'Standard workflow': [
      ['A repair order starts execution R17.', 'The worker creates job J8 and returns its identifier.', 'The workflow carries J8 into the approval state and waits.', 'Approval completes the execution with a recorded outcome.'],
      'The worker returned J8, but the approval state receives an empty object. Where should you check output mapping?',2,'Inspect how task results are merged and passed to the following state.'],
    'Express workflow': [
      ['A short validation run receives event E42.', 'Two quick checks validate the code and product.', 'A temporary lookup failure triggers a bounded retry.', 'The run succeeds on the second attempt and writes its outcome to configured logs.'],
      'A temporary error immediately ends the run although another attempt should be allowed. Where should you check the error matcher?',2,'Verify the retry rule matches the actual error and has attempts remaining.'],
    'Private backend': [
      ['The app asks for the status of repair R17.', 'GET /repairs/R17 selects a private integration.', 'The link carries traffic toward the internal load balancer.', 'The repair service looks up R17 and returns “pending”.'],
      'The route matches and the backend is healthy. The private integration reports its link is unavailable. Which path needs attention?',2,'Check link status and network reachability before changing application code.'],
    'Workflow': [
      ['The client submits repair R17 once.', 'The API starts an execution and receives its identifier.', 'A cost of $600 exceeds the $500 limit and requires approval.', 'The client uses the execution identifier to check progress later.'],
      'A $600 job was automatically approved despite a $500 threshold. Where is the business rule evaluated?',2,'Inspect the choice condition and the value passed into it.'],
    'Converse': [
      ['Send the question as a user message with a text block.', 'The application uses the same message envelope across supported models.', 'The service translates the request for the selected model.', 'The application reads text from output.message.content.'],
      'The service returns a valid message. The app looks for a native completion field and displays nothing. Which stage needs a different parser?',3,'Read the common message structure and handle the returned content block types.'],
    'InvokeModel': [
      ['Build a body using the chosen model’s documented field names.', 'Send the body with its model identifier.', 'The model interprets the native prompt and generation settings.', 'Decode the response body according to that model’s schema.'],
      'After switching models, validation rejects a field from the previous provider. Where should the body change?',0,'Update the native payload builder for the selected model.'],
    'Text generation': [
      ['Ask for a one-sentence summary of page 8.', 'Choose a model capable of producing text from the supplied passage.', 'The model generates “Inspect the seal” one token at a time.', 'The app displays the sentence to the technician.'],
      'The selected model only returns numeric vectors. Which decision prevents a written summary?',1,'Select a generative model for the required output modality.'],
    'Embedding search': [
      ['The query describes a worn pump seal.', 'Use the encoder compatible with the manual index.', 'The output is a numeric representation of the symptom.', 'Compare query and passage coordinates to rank related pages.'],
      'The vectors are compatible, but the app sorts cosine similarity from lowest to highest. Where is the ordering wrong?',3,'For cosine similarity the larger score is closer. Distance metrics can use the opposite order.'],
    'Lower temperature': [
      ['Two candidate tokens have scores 2 and 1.', 'At T = 0.5 the scores become 4 and 2. The gap doubles.', 'Softmax gives the leading token about 88% probability.', 'In 100 draws expect about 88 first choices, with variation.'],
      'An engineer multiplies the scores by 0.5. The gap shrinks instead of growing. Which operation is wrong?',1,'Divide logits by the positive temperature before softmax.'],
    'Higher temperature': [
      ['Use the same two scores, 2 and 1.', 'At T = 2 they become 1 and 0.5. The gap halves.', 'Softmax assigns roughly 62% and 38%.', 'The second choice now occurs more often across repeated draws.'],
      'Probabilities are 62% and 38%, yet the code always takes the maximum. Where is variety lost?',3,'Greedy selection ignores the chance of drawing the second token.'],
    'Synchronous': [
      ['The operator uploads one pump image and waits.', 'The endpoint accepts the image for immediate processing.', 'The model predicts a seal defect in 180 ms.', 'The same open request carries the prediction back.'],
      'Processing takes 180 ms, but the caller gives up after 100 ms. Which stage sets this deadline?',0,'Check the caller timeout against end-to-end latency.'],
    'Asynchronous': [
      ['The app provides the S3 location of a large inspection recording.', 'A queue absorbs the burst while workers are busy.', 'A worker processes the recording after capacity becomes available.', 'The client reads the prediction from the output location.'],
      'Workers are idle because capacity is zero and waiting jobs accumulate. Where can you observe the backlog?',1,'Inspect queue depth and scaling behavior before resubmitting jobs.'],
    'Production variants': [
      ['A customer requests a fault classification.', 'The endpoint chooses one variant per request using the configured weights.', 'A serves roughly 90 of 100 requests over time.', 'B serves roughly 10 of 100 requests over time.', 'When A is selected the customer sees A’s classification.', 'When B is selected the customer sees B’s classification.'],
      'Over a million requests B serves about half the traffic. Neither variant is explicitly targeted. Where should you inspect the split?',1,'Check the deployed weights. The percentages describe routing probabilities.'],
    'Shadow variant': [
      ['A customer sends a live classification request.', 'For this sampled request the endpoint sends a copy to the candidate.', 'Production predicts seal wear and remains customer-facing.', 'The candidate predicts a valve fault on the same input.', 'The customer receives the production prediction only.', 'The candidate prediction is captured for offline comparison.'],
      'Both models ran. An analyst wants to inspect the candidate disagreement without changing the customer response. Where should they look?',5,'Compare captured shadow results with production results for the same input.'],
    'Retrieval': [
      ['The technician asks for the current warranty period.', 'Search finds the revised 24-month policy.', 'The prompt includes the dated policy excerpt with the question.', 'The model answers 24 months without changing its weights.'],
      'Search found the revision, but the model input includes only the user question. Where was evidence dropped?',2,'Inspect prompt assembly and context truncation.'],
    'Fine-tuning': [
      ['Collect examples of repair notes paired with structured summaries.', 'Standardize field names and reserve a held-out test set.', 'Training adjusts parameters to reproduce the desired format.', 'Evaluate unseen repair notes with the customized model.'],
      'The same field has three conflicting labels in training examples. Where should they be reconciled?',1,'Normalize labels before training so examples teach one convention.'],
    'Original weights': [
      ['The baseline contains one billion parameters.', 'FP16 uses two bytes per weight, about 2 GB total.', 'A batch of images also requires activation memory.', 'Record peak memory and p95 latency on a fixed workload.'],
      'The estimate counted only weights. Which stage creates temporary activations?',2,'Measure peak memory while the model processes a representative batch.'],
    'Quantized weights': [
      ['Start with the same trained model and validation set.', 'Represent weights in INT8, roughly 1 GB before extra metadata.', 'Run the lower-precision model on the target hardware.', 'Compare accuracy and latency on the same images as the baseline.'],
      'The new model appears faster but was tested with half the batch size. Which stage must control this difference?',3,'Repeat the benchmark with equivalent inputs, concurrency and batch size.'],
    'Permission evaluation': [
      ['The maintenance role requests s3:GetObject on manual.pdf.', 'Its identity policy grants reads on the manuals prefix.', 'The applicable boundaries and organization policies permit the read.', 'With no explicit deny or other restriction, the read succeeds.'],
      'The role is allowed to list the bucket but has no read grant anywhere. Where is the missing grant checked?',1,'Listing a bucket does not grant permission to read its objects.'],
    'SCP restriction': [
      ['The same member-account role requests the same manual.', 'An applicable SCP explicitly denies s3:GetObject.', 'The role’s read grant cannot override this restriction.', 'The request fails even though the identity policy allows reading.'],
      'The identity grant is unchanged. Moving the account to a different organizational unit introduced an explicit deny. Where should you investigate?',1,'Review the policies inherited through the new organizational path.'],
    'Customer app': [
      ['Maya signs into the repair portal with her customer account.', 'The user pool checks her credentials and configured challenges.', 'The app receives signed tokens with expiry times.', 'The API validates the access token and required scope before showing repairs.'],
      'The API accepts an expired token. Where is the missing check?',3,'The receiving API must verify token validity, including expiration.'],
    'Workforce access': [
      ['Lee needs the operations account to investigate a repair.', 'The workforce portal authenticates Lee through its identity source.', 'Lee’s group is assigned a permission set for the operations account.', 'Lee selects that account and obtains the assigned role session.'],
      'Lee signs in but the operations account is absent from the portal. Where should you inspect group access?',2,'Verify the account assignment and permission set for Lee’s group.'],
    'Input assessment': [
      ['A user asks for a repair estimate.', 'The configured denied topic covers investment advice.', 'The repair question is unrelated and passes the check.', 'The model can now generate the repair estimate.'],
      'A legitimate repair request matches an overly broad denied topic. Where should the topic definition be reviewed?',1,'Narrow the configured topic and retest allowed and disallowed examples.'],
    'Output assessment': [
      ['The draft reply includes a@example.org.', 'A sensitive-information rule identifies the email address.', 'The configured masking action replaces the address with {EMAIL}.', 'The user sees the repair instructions with the address hidden.'],
      'The email was detected, but the entire reply was blocked instead of masked. Which decision needs changing?',2,'Review the action attached to the detected information type.'],
    'Retrieval evaluation': [
      ['The reference set identifies pages 8 and 9 as relevant.', 'The top three results are pages 8, 4 and 2.', 'Only page 8 overlaps the reference set.', 'Recall at three is 1 ÷ 2 = 50%. Precision at three is 1 ÷ 3.'],
      'An evaluator reports recall of one third despite identifying one of two relevant pages. Where was the denominator chosen?',3,'Recall divides by all relevant pages. Precision divides by returned pages.'],
    'Generation evaluation': [
      ['The answer claims 60 Nm. The passage says only “inspect seal”.', 'No sentence in the supplied evidence supports 60 Nm.', 'Flag the claim as ungrounded even if it sounds plausible.', 'A release rule can reject answers with unsupported specifications.'],
      'The score correctly flags the unsupported number, yet the release goes ahead. Where should the threshold be enforced?',3,'Inspect the release decision that consumes the evaluation score.'],
    'Cache hit': [
      ['A reader asks for the public English repair manual.', 'The cache key includes the path and selected language.', 'A fresh English copy already matches that key.', 'The reader gets the stored page without an origin request.'],
      'French and English requests incorrectly share a copy because language is missing from the key. Where should you inspect the cache policy?',1,'Include the representation-changing value in the cache key.'],
    'Cache miss': [
      ['The first reader asks for a new manual revision.', 'The edge finds no usable copy for this revision.', 'The origin request must carry the revision parameter to the API.', 'The backend returns the revision, which can be cached if eligible.'],
      'The edge distinguishes revisions but the API receives no revision parameter. Which handoff should you inspect?',2,'Inspect the request sent to the origin, including any rewrites, before debugging the backend lookup.']
  };


  for (const lane of diagram.querySelectorAll('.concept-lane')) {
    const title = lane.querySelector('h3');
    const [observations, question, answerIndex, explanation] = cases[title.textContent];
    const boxes = [...lane.querySelectorAll('.flow-box')];
    const labels = boxes.map(box => [...box.querySelectorAll('tspan')].map(t => t.textContent).join(' '));
    const challenge = element('button', 'Diagnose a case', lane);
    challenge.type = 'button';
    challenge.className = 'case-toggle';
    title.after(challenge);
    const prompt = element('div', '', lane);
    prompt.className = 'case-prompt';
    challenge.after(prompt);
    const detail = element('div', '', lane);
    detail.className = 'lesson-stage';
    detail.setAttribute('aria-live', 'polite');
    let solving = false;

    function show(i) {
      boxes.forEach((box,j) => {
        box.classList.toggle('current', i === j);
        box.setAttribute('aria-pressed', i === j);
      });
      detail.replaceChildren();
      if (!solving) {
        element('strong', labels[i], detail);
        element('div', observations[i], detail);
      } else if (i === answerIndex) {
        element('strong', 'Correct · ' + labels[i], detail);
        element('div', explanation, detail);
      } else {
        element('strong', 'Try another stage · ' + labels[i], detail);
        element('div', observations[i], detail);
      }
      detail.dataset.result = !solving ? 'example' : i === answerIndex ? 'correct' : 'retry';
    }
    const steps = controls(lane, labels, show);
    steps.classList.add('lesson-mobile');
    detail.before(steps);
    boxes.forEach((box,i) => {
      box.ownerSVGElement.setAttribute('role','group');
      box.setAttribute('role','button');
      box.setAttribute('tabindex','0');
      box.setAttribute('aria-label',labels[i]);
      box.onclick = () => steps.children[i].click();
      box.onkeydown = event => {
        if (['Enter',' '].includes(event.key)) {
          event.preventDefault();
          box.onclick();
        }
      };
    });

    function setChallenge(active) {
      solving = active;
      challenge.textContent = active ? 'Back to example' : 'Diagnose a case';
      challenge.setAttribute('aria-pressed', active);
      prompt.textContent = active ? question : 'Select a stage to see how the example changes.';
      if (!active) {
        steps.firstChild.click();
        return;
      }
      for (const node of [...boxes, ...steps.children]) {
        node.classList.remove('current');
        node.setAttribute('aria-pressed', 'false');
      }
      detail.dataset.result = 'question';
      detail.textContent = 'Choose a stage in the diagram to test your diagnosis.';
    }
    challenge.onclick = () => setChallenge(!solving);
    setChallenge(false);
  }
})();
