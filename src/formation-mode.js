export function createFormationMode() {
  let current = 'mountain';
  const listeners = new Set();
  return {
    get current() { return current; },
    set(mode) {
      if (!['mountain', 'tower'].includes(mode) || mode === current) return;
      current = mode;
      listeners.forEach(listener => listener(mode));
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(current);
      return () => listeners.delete(listener);
    },
  };
}

export function bindFormationToggle(root, formationMode, onChange, signal) {
  const buttons = [...root.querySelectorAll('[data-formation]')];
  for (const button of buttons) {
    button.addEventListener('click', () => formationMode.set(button.dataset.formation), { signal });
  }
  const unsubscribe = formationMode.subscribe(mode => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.formation === mode));
    onChange(mode);
  });
  signal.addEventListener('abort', unsubscribe, { once: true });
}
