// Formatting shared by Learn and Practice.
export { lessonLabel, partName } from '../../core/course/catalog.js';

export function formatDate(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const scoreText = (n) => (typeof n === 'number' ? String(n) : '–');
export const percentText = (n) => (typeof n === 'number' ? `${n}%` : '–');

// Small UI preferences kept in the window's localStorage (sidebar, text size).
export const prefs = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};
