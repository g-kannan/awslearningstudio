(() => {
const routes = {
  sqs: {
    title: 'Buffer work in a queue',
    steps: [['Source', 'S3 object created'], ['Queue', 'Standard SQS queue'], ['Consumer', 'Worker polls and deletes after success']],
    detail: 'Use when workers need to absorb bursts or control processing rate. Lambda can poll the queue through an event source mapping.'
  },
  sns: {
    title: 'Fan out to subscribers',
    steps: [['Source', 'S3 object created'], ['Topic', 'Standard SNS topic'], ['Delivery', 'Each subscribed endpoint receives a notification']],
    detail: 'Use for independent subscribers. Subscribe separate SQS queues when each subscriber needs a backlog.'
  },
  lambda: {
    title: 'Invoke a function',
    steps: [['Source', 'S3 object created'], ['Invocation', 'Asynchronous Lambda invocation'], ['Processing', 'Function reads the object and processes it']],
    detail: 'Use for short event-driven processing. Grant S3 invoke permission and the function role access to the object.'
  },
  eventbridge: {
    title: 'Route with rules',
    steps: [['Source', 'S3 object created'], ['Bus', 'EventBridge default event bus'], ['Rule', 'Matching rules send events to targets']],
    detail: 'Use when multiple routes need event patterns. Enable EventBridge on the bucket and configure each rule and target.'
  }
};
const target = document.getElementById('target');
function showRoute() {
  const route = routes[target.value];
  document.getElementById('route-title').textContent = route.title;
  const steps = route.steps.map(([label, description]) => {
    const item = document.createElement('li');
    const heading = document.createElement('strong');
    const text = document.createElement('span');
    heading.textContent = label;
    text.textContent = description;
    item.append(heading, text);
    return item;
  });
  document.getElementById('route-steps').replaceChildren(...steps);
  document.getElementById('route-detail').textContent = route.detail;
}
target.addEventListener('change', showRoute);
showRoute();

/* Populate the introductory panels created by the shared guide navigation. */
const conceptPanel = document.getElementById('concept');
const decisionPanel = document.getElementById('decision');
if (conceptPanel && decisionPanel) {
  const conceptText = document.createElement('p');
  conceptText.textContent = 'S3 emits a notification when a configured bucket event occurs. The message describes the event and identifies the object. Consumers use the bucket and key to read the object if needed.';
  conceptPanel.append(conceptText);
  const examples = document.createElement('ul');
  for (const text of [
    'Object creation: s3:ObjectCreated:* includes Put, Post, Copy and completed multipart uploads.',
    'Object removal: s3:ObjectRemoved:* covers explicit deletes and delete marker creation. Lifecycle expiration has separate event types.',
    'Other events include restore completion, replication failures and object tagging changes.'
  ]) {
    const item = document.createElement('li');
    item.textContent = text;
    examples.append(item);
  }
  conceptPanel.append(examples);
  const decisionText = document.createElement('p');
  decisionText.textContent = 'Choose SQS for a backlog, SNS for push fan-out, Lambda for direct execution, or EventBridge for rules that route events by content. Open Explore the event routes to compare each path.';
  decisionPanel.append(decisionText);
}

})();
