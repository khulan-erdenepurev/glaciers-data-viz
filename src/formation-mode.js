export function createFormationMode() {
  let current = 'mountain';
  const listeners = new Set();
  const stockListeners = new Set();
  let showIceStock = true;
  return {
    get current() { return current; },
    get showIceStock() { return showIceStock; },
    setIceStock(value) {
      if (value === showIceStock) return;
      showIceStock = value;
      stockListeners.forEach(listener => listener(value));
    },
    subscribeIceStock(listener) {
      stockListeners.add(listener);
      listener(showIceStock);
      return () => stockListeners.delete(listener);
    },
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


export function bindIceStockToggle(root, formationMode, onChange, signal) {
  const toggles = [...root.querySelectorAll('[data-show-ice-stock]')];
  for (const toggle of toggles) {
    toggle.addEventListener('change', () => formationMode.setIceStock(toggle.checked), { signal });
  }
  const unsubscribe = formationMode.subscribeIceStock(visible => {
    for (const toggle of toggles) toggle.checked = visible;
    onChange(visible);
  });
  signal.addEventListener('abort', unsubscribe, { once: true });
}
