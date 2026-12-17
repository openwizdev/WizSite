export function calUrl(base, { name = '', who, budget, uses = [], goal }) {
  const url = new URL(base);
  url.search = '';
  if (name.trim()) url.searchParams.set('name', name.trim());
  url.searchParams.set('notes', [
    `Who: ${who}`,
    `Budget: ${budget}`,
    `Uses: ${uses.join(', ')}`,
    `30-day goal: ${Array.from(goal.trim()).slice(0, 320).join('')}`
  ].join('\n'));
  return url.href;
}

function setup(form) {
  const steps = [...form.querySelectorAll('.book-step')];
  const prev = form.querySelector('[data-prev]');
  const next = form.querySelector('[data-next]');
  const submit = form.querySelector('[data-submit]');
  const error = form.querySelector('.book-error');
  let current = 0;

  function show(index) {
    current = index;
    steps.forEach((step, i) => { step.hidden = i !== index; });
    form.querySelector('[data-step-label]').textContent = `Step ${index + 1} of ${steps.length}`;
    form.querySelector('[data-step-bar]').style.width = `${100 * (index + 1) / steps.length}%`;
    prev.hidden = index === 0;
    next.hidden = index === steps.length - 1;
    submit.hidden = !next.hidden;
    error.hidden = true;
    if (form.isConnected) {
      const title = steps[index].querySelector('h2');
      title.tabIndex = -1;
      title.focus();
    }
  }

  function advance() {
    const data = new FormData(form);
    const message = [
      'Choose who the call is for.',
      'Choose a monthly budget.',
      '',
      'Enter your 30-day goal.'
    ][current];
    if ((current === 0 && !data.has('who')) || (current === 1 && !data.has('budget')) ||
        (current === 3 && !data.get('goal').trim())) {
      error.textContent = message;
      error.hidden = false;
      return;
    }
    if (current < steps.length - 1) {
      show(current + 1);
      return;
    }
    window.location.assign(calUrl(form.dataset.cal, {
      name: data.get('name'), who: data.get('who'), budget: data.get('budget'),
      uses: data.getAll('uses'), goal: data.get('goal')
    }));
  }

  prev.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', advance);
  form.addEventListener('click', event => {
    if (event.detail > 0 && event.target.matches('input[type="radio"]')) advance();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    advance();
  });
  show(0);
}

if (typeof document !== 'undefined') {
  const template = document.getElementById('book-intake');
  const form = template.content.querySelector('form');
  setup(form);
  template.replaceWith(form);
}
