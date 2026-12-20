(() => {
  const dimensions = document.getElementById('dimensions');
  const count = document.getElementById('vector-count');
  const precision = document.getElementById('precision');
  const chart = document.getElementById('storage-chart');
  const perVector = document.getElementById('per-vector');
  const total = document.getElementById('total-storage');
  const sizes = [256, 384, 512, 1024, 3072];
  const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  const ns = 'http://www.w3.org/2000/svg';

  function storageLabel(bytes) {
    for (const [unit, divisor] of [['TB', 1e12], ['GB', 1e9], ['MB', 1e6], ['KB', 1e3]]) {
      if (bytes >= divisor) return `${format.format(bytes / divisor)} ${unit}`;
    }
    return `${format.format(bytes)} B`;
  }

  function svgElement(tag, attributes, content) {
    const element = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function update() {
    const dimension = Number(dimensions.value);
    const bytes = Number(precision.value);
    const vectors = Number(count.value);
    const valid = Number.isSafeInteger(vectors) && vectors >= 1 && vectors <= 1e12;
    perVector.textContent = `${format.format(dimension * bytes)} B`;
    total.textContent = valid ? storageLabel(dimension * bytes * vectors) : 'Enter a valid vector count';
    chart.replaceChildren();
    if (!valid) return;
    sizes.forEach((size, index) => {
      const y = index * 34 + 5;
      const label = storageLabel(size * bytes * vectors);
      chart.append(
        svgElement('text', { x: 2, y: y + 17, fill: 'currentColor', 'font-size': 12 }, format.format(size)),
        svgElement('rect', { x: 56, y, width: size / 3072 * 245, height: 24, rx: 4, fill: 'currentColor', opacity: size === dimension ? 1 : 0.36 }),
        svgElement('text', { x: 310, y: y + 17, fill: 'currentColor', 'font-size': 12 }, label)
      );
    });
    chart.setAttribute('aria-label', `Raw storage for ${format.format(vectors)} vectors at ${bytes} bytes per value. Selected dimension: ${dimension}, total: ${total.textContent}.`);
  }
  for (const control of [dimensions, count, precision]) control.addEventListener('input', update);
  update();
})();
