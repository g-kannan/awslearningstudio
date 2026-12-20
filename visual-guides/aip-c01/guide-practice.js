
const main = document.querySelector('main');
let savedTheme = null;
try { savedTheme = localStorage.getItem('aip-c01-app-theme') || localStorage.getItem('aip-c01-guide-theme'); } catch { /* use system preference */ }
document.body.dataset.theme = savedTheme === 'dark' || savedTheme === 'light'
  ? savedTheme
  : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const guideHeader = main?.querySelector(':scope > header');
if (guideHeader) {
  const themeToggle = document.createElement('button');
  themeToggle.type = 'button';
  themeToggle.className = 'guide-theme-toggle';
  themeToggle.setAttribute('aria-label', 'Switch color theme');
  themeToggle.addEventListener('click', () => {
    const nextTheme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    document.body.dataset.theme = nextTheme;
    localStorage.setItem('aip-c01-app-theme', nextTheme);
    themeToggle.textContent = nextTheme === 'dark' ? 'Light theme' : 'Dark theme';
    themeToggle.setAttribute('aria-label', `Switch to ${nextTheme === 'dark' ? 'light' : 'dark'} theme`);
  });
  themeToggle.textContent = document.body.dataset.theme === 'dark' ? 'Light theme' : 'Dark theme';
  themeToggle.setAttribute('aria-label', `Switch to ${document.body.dataset.theme === 'dark' ? 'light' : 'dark'} theme`);
  guideHeader.append(themeToggle);
}
const sections = [...main.querySelectorAll(':scope > section, :scope > footer')];
// Assign legacy fragment IDs before changing reading order.
sections.forEach((panel, i) => panel.id ||= 'guide-section-' + (i + 1));
const limits = main.querySelector('#service-limits');
if (sections.includes(limits)) {
  sections.splice(sections.indexOf(limits), 1);
  const practice = sections.find(panel => panel.matches('footer') || /practice|quiz|references/i.test(panel.querySelector('h2').textContent));
  sections.splice(practice ? sections.indexOf(practice) : sections.length, 0, limits);
  main.insertBefore(limits, practice || null);
}
function newPanel(id, title) {
  const panel = document.createElement('section');
  panel.id = id;
  const heading = document.createElement('h2');
  heading.textContent = title;
  panel.append(heading);
  return panel;
}
const conceptPanel = newPanel('concept', 'Concept');
const decisionPanel = newPanel('decision', 'When to use');
sections[0].before(conceptPanel);
const beforeExam = sections.includes(limits) ? limits : sections.at(-1);
beforeExam.before(decisionPanel);
sections.splice(sections.indexOf(beforeExam), 0, decisionPanel);
sections.unshift(conceptPanel);
if (sections.length > 1) {
  const tabs = document.createElement('div');
  tabs.className = 'section-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Guide sections');
  const buttons = sections.map((section, index) => {
    const heading = section.querySelector('h2');
    const button = document.createElement('button');
    section.id ||= `guide-section-${index + 1}`;
    button.id = `guide-tab-${index + 1}`;
    button.type = 'button';
    button.textContent = section === limits ? 'Exam traps & limits' : heading.textContent;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', section.id);
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', button.id);
    tabs.append(button);
    return button;
  });
  function selectSection(index, focus = false) {
    sections.forEach((section, i) => {
      section.hidden = i !== index;
      buttons[i].setAttribute('aria-selected', String(i === index));
      buttons[i].tabIndex = i === index ? 0 : -1;
    });
    if (focus) buttons[index].focus();
  }
  buttons.forEach((button, index) => {
    button.addEventListener('click', () => selectSection(index));
    button.addEventListener('keydown', (event) => {
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
      else if (event.key === 'ArrowLeft') next = (index + buttons.length - 1) % buttons.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else return;
      event.preventDefault();
      selectSection(next, true);
    });
  });
  main.querySelector(':scope > header').after(tabs);
  function showAnchor() {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id && document.getElementById(id);
    const index = target ? sections.findIndex(section => section === target || section.contains(target)) : -1;
    selectSection(index < 0 ? 0 : index);
  }
  window.addEventListener('hashchange', showAnchor);
  showAnchor();
}

for (const quiz of document.querySelectorAll('[data-quiz]')) {
  const choices = [...quiz.querySelectorAll('input[type="checkbox"]')];
  const explanations = quiz.querySelectorAll('.choice-feedback');
  const result = quiz.querySelector('.quiz-result');

  quiz.addEventListener('submit', (event) => {
    event.preventDefault();
    const correct = choices.every((choice) => choice.checked === choice.hasAttribute('data-correct'));
    result.textContent = correct ? 'Correct. Your choices meet all the requirements.' : 'Review how each option affects the requirements.';
    for (const explanation of explanations) explanation.hidden = false;
  });

  quiz.addEventListener('change', () => {
    result.textContent = '';
    for (const explanation of explanations) explanation.hidden = true;
  });
}
