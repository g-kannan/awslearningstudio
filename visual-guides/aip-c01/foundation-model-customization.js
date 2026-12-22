const scenarios = {
  policies: {
    title: 'RAG',
    text: 'An assistant answers from policies that change weekly and must cite the current version. Ingest updated documents and retrieve authorized passages for each question.',
    why: 'A training job would need a new model version to incorporate changes and would not automatically supply the source for each answer.',
  },
  labels: {
    title: 'Supervised fine-tuning',
    text: 'A support team has labeled examples for a fixed set of ticket categories. Fine-tune a compatible model and evaluate classification on held-out tickets.',
    why: 'The central requirement is consistent task behavior. Retrieval is useful when classification also requires external reference material.',
  },
  domain: {
    title: 'Continued pre-training',
    text: 'A large unlabeled corpus of specialist engineering reports can help a compatible model adapt to domain language across several tasks.',
    why: 'Evaluate the domain gain and general capabilities after training. Use retrieval when answers require traceable, changing facts.',
  },
  combined: {
    title: 'RAG plus fine-tuning',
    text: 'A chatbot needs current cited policy details and an established response style. Retrieve authorized policy passages and evaluate a model trained on representative style examples.',
    why: 'The retrieved sources supply current evidence. Fine-tuning can improve the response behavior when a prompt and validation baseline are insufficient.',
  },
};

const scenarioButtons = document.querySelectorAll('[data-case]');
for (const button of scenarioButtons) {
  button.addEventListener('click', () => {
    const selected = scenarios[button.dataset.case];
    for (const option of scenarioButtons) {
      option.setAttribute('aria-pressed', String(option === button));
    }
    document.getElementById('scenario-title').textContent = selected.title;
    document.getElementById('scenario-text').textContent = selected.text;
    document.getElementById('scenario-why').textContent = selected.why;
  });
}
