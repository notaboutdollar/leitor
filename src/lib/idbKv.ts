import { createStore, del, get, set, update } from 'idb-keyval';
import type { Kv } from './libraryStore.ts';

const store = createStore('leitor', 'kv');

export const idbKv: Kv = {
  get: (key) => get(key, store),
  set: (key, value) => set(key, value, store),
  del: (key) => del(key, store),
  update: (key, updater) => update(key, updater, store),
};
