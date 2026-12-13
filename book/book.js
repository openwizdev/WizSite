(() => {
  const form = document.getElementById('book-form');
  if (!form) return;
  const steps = [...form.querySelectorAll('.book-step')];
  const label = form.querySelector('[data-step-label]');
  const bar = form.querySelector('[data-step-bar]');
  const prevBtn = form.querySelector('[data-prev]');
  const nextBtn = form.querySelector('[data-next]');
  const submitBtn = form.querySelector('[data-submit]');
  const errorEl = form.querySelector('.book-error');
  const calBase = form.dataset.cal || 'https://cal.com/openwiz-jake/setup';
  let current = 0;

  form.classList.add('is-ready');

  const showError = msg => {
    errorEl.textContent = msg || '';
    errorEl.hidden = !msg;
  };

  const render = () => {
    steps.forEach((step, i) => step.classList.toggle('is-active', i === current));
    if (label) label.textContent = `Step ${current + 1} of ${steps.length}`;
    if (bar) bar.style.width = `${((current + 1) / steps.length) * 100}%`;
    prevBtn.hidden = current === 0;
    const isLast = current === steps.length - 1;
    nextBtn.hidden = isLast;
    submitBtn.hidden = !isLast;
    showError('');
    const focusable = steps[current].querySelector('textarea, input[type="text"], input:checked, input');
    if (focusable && current > 0) focusable.focus({ preventScroll: true });
  };

  const validateStep = index => {
    if (index === 0 && !form.querySelector('input[name="camp"]:checked')) {
      showError('Pick the option that best matches what you want to do.');
      return false;
    }
    if (index === 1 && !form.querySelector('input[name="team"]:checked')) {
      showError('Pick your team or setup context so we match the right call.');
      return false;
    }
    return true;
  };

  const buildCalUrl = () => {
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const camp = String(data.get('camp') || '').trim();
    const team = String(data.get('team') || '').trim();
    const stack = data.getAll('stack').map(v => String(v).trim()).filter(Boolean);
    const goal = String(data.get('goal') || '').trim();
    const lines = [];
    if (camp) lines.push(`Camp: ${camp}`);
    if (team) lines.push(`Team: ${team}`);
    if (stack.length) lines.push(`Stack: ${stack.join(', ')}`);
    if (goal) lines.push(`30-day goal: ${goal}`);
    const url = new URL(calBase);
    if (name) url.searchParams.set('name', name);
    if (lines.length) url.searchParams.set('notes', lines.join('\n'));
    return url.toString();
  };

  prevBtn.addEventListener('click', () => {
    if (current > 0) {
      current -= 1;
      render();
    }
  });

  nextBtn.addEventListener('click', () => {
    if (!validateStep(current)) return;
    if (current < steps.length - 1) {
      current += 1;
      render();
    }
  });

  form.addEventListener('change', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.type === 'radio') {
      showError('');
      if ((target.name === 'camp' && current === 0) || (target.name === 'team' && current === 1)) {
        window.setTimeout(() => {
          if ((target.name === 'camp' && current === 0) || (target.name === 'team' && current === 1)) {
            current += 1;
            render();
          }
        }, 160);
      }
    }
  });

  form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'text') {
      event.preventDefault();
      if (validateStep(current) && current < steps.length - 1) {
        current += 1;
        render();
      }
    }
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!validateStep(current)) return;
    if (typeof navigator.sendBeacon === 'function') navigator.sendBeacon('/api/count', 'book-call');
    window.location.assign(buildCalUrl());
  });

  render();
})();
