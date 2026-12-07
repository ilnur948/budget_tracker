const listeners = new Set();
const state = {
  transactions: [],
  categories: [],
  filters: { type: '', month: '', search: '' },
  editingId: null,
};

export function getState() { return state; }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function setState(patch) { Object.assign(state, patch); notify(); }
export function notify() { listeners.forEach((fn) => fn(state)); }
