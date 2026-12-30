// Practice screens register themselves here by name; go() shows one.
import { state } from './state.js';

const views = {};

export function register(name, view) {
  views[name] = view;
}

export function go(view, arg) {
  state.view = view;
  return (views[view] || views.levels)(arg);
}
