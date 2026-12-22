const parameterCount = document.getElementById('parameter-count');
const weightBits = document.getElementById('weight-bits');

function updateWeightEstimate() {
  const parameters = Number(parameterCount.value);
  const bits = Number(weightBits.value);
  const baseline = parameters * 16 / 8;
  const selected = parameters * bits / 8;
  const formatGB = value => `${Number(value.toFixed(2))} GB`;
  document.getElementById('base-size').textContent = formatGB(baseline);
  document.getElementById('chosen-size').textContent = formatGB(selected);
  document.getElementById('chosen-bar').style.width = `${bits / 16 * 100}%`;
  document.getElementById('saving').textContent = `${(1 - bits / 16) * 100}% less weight storage`;
}

parameterCount.addEventListener('change', updateWeightEstimate);
weightBits.addEventListener('change', updateWeightEstimate);
updateWeightEstimate();
