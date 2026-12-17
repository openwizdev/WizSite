export function startTour(walk, motion) {
  const steps = [...walk.querySelectorAll('tbody button')];
  const pause = walk.querySelector('#pause');
  let current = 0;
  let paused = false;
  let timer;

  function show(index) {
    current = index;
    steps.forEach((step, i) => {
      if (motion.matches || i !== index) step.removeAttribute('aria-current');
      else step.setAttribute('aria-current', 'step');
    });
  }

  function update() {
    clearInterval(timer);
    pause.hidden = motion.matches;
    steps.forEach(step => { step.disabled = motion.matches; });
    show(current);
    if (!motion.matches && !paused && !walk.matches(':hover, :focus-within')) {
      timer = setInterval(() => show(current === steps.length - 1 ? 0 : current + 1), 7000);
    }
  }

  steps.forEach((step, index) => {
    step.addEventListener('focus', () => show(index));
    step.addEventListener('click', () => show(index));
  });
  pause.addEventListener('click', () => {
    paused = !paused;
    pause.textContent = paused ? 'Resume tour' : 'Pause tour';
    update();
  });
  for (const event of ['mouseenter', 'mouseleave', 'focusin', 'focusout']) {
    walk.addEventListener(event, update);
  }
  motion.addEventListener('change', update);
  update();
}

export function showNumbers(panel, pending, data, parse) {
  panel.hidden = true;
  pending.hidden = false;
  try {
    const receipt = parse(data);
    if (!receipt?.results_commit || !receipt.metrics || !/^https:\/\//.test(receipt.link)) return;
    const { passes, wall_minutes, tokens, attempts } = receipt.metrics;
    panel.querySelector('pre').textContent = [
      receipt.method, 'Passes — ' + passes, 'Median minutes — ' + wall_minutes,
      'Tokens — ' + tokens, 'Attempts — ' + attempts,
    ].join('\n');
    panel.querySelector('a').href = receipt.link;
    panel.hidden = false;
    pending.hidden = true;
  } catch {
    return;
  }
}

async function setupProof() {
  const controls = document.querySelector('#controls');
  controls.replaceWith(controls.content);
  const card = document.querySelector('#card');
  const output = document.querySelector('#output');
  let parser;
  try {
    parser = await import(document.querySelector('#proof-parser').href);
  } catch {
    card.disabled = true;
    output.textContent = 'Proof viewer unavailable. Reload to try again.';
    return;
  }
  function preview() {
    output.textContent = card.value ? parser.parseRedactedCard(card.value) : '';
  }
  card.addEventListener('input', preview);
  preview();
  try {
    const { default: data } = await import('./proof.json', { with: { type: 'json' } });
    const comparison = document.querySelector('#comparison');
    const panel = comparison.content.querySelector('#numbers');
    showNumbers(panel, document.querySelector('#pending'), data, parser.parseHeadToHead);
    if (!panel.hidden) comparison.replaceWith(panel);
  } catch {
    return;
  }
}

if (typeof document !== 'undefined') {
  startTour(document.querySelector('#walk'), matchMedia('(prefers-reduced-motion: reduce)'));
  setupProof();
}
