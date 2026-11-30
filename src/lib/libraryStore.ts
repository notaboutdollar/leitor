import {
  clampPage,
  clampZoom,
  displayTitle,
  isTheme,
  sanitizeBookmarks,
  toggleBookmark,
  type Bookmark,
  type ThemeName,
} from './reading.ts';

export type BookMeta = {
  id: string;
  title: string;
  fileName: string;
  addedAt: number;
  pageCount: number;
  lastPage: number;
  opened: boolean;
  /** When the reading position was last saved (0 if never). Picks "Continuar lendo". */
  lastReadAt: number;
  zoom: number;
  bookmarks: Bookmark[];
  cover: string;
};

export type NewBook = {
  title: string;
  fileName: string;
  pageCount: number;
  cover: string;
  bytes: Uint8Array;
  addedAt?: number;
};

export type Kv = {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  update<T>(key: string, updater: (current: T | undefined) => T): Promise<void>;
};

const INDEX_KEY = 'books';
const SETTINGS_KEY = 'settings';

const metaKey = (id: string) => `book:${id}`;
const fileKey = (id: string) => `file:${id}`;

export type Library = ReturnType<typeof createLibrary>;

export function createLibrary(kv: Kv, now: () => number = Date.now) {
  async function readIndex(): Promise<string[]> {
    const raw = await kv.get<unknown>(INDEX_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter((id): id is string => typeof id === 'string');
  }

  async function patch(id: string, change: (book: BookMeta) => BookMeta): Promise<BookMeta | null> {
    const existing = await kv.get<BookMeta>(metaKey(id));
    if (!existing) return null;
    let result: BookMeta | null = null;
    await kv.update<BookMeta>(metaKey(id), (current) => {
      const next = normalize(change(normalize(current ?? existing)));
      result = next;
      return next;
    });
    return result;
  }

  return {
    async list(): Promise<BookMeta[]> {
      const ids = await readIndex();
      const seen = new Set<string>();
      const books: BookMeta[] = [];
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const stored = await kv.get<BookMeta>(metaKey(id));
        if (stored) books.push(normalize(stored));
      }
      books.sort((a, b) => b.addedAt - a.addedAt || a.title.localeCompare(b.title, 'pt-BR'));
      return books;
    },

    async get(id: string): Promise<BookMeta | null> {
      const stored = await kv.get<BookMeta>(metaKey(id));
      return stored ? normalize(stored) : null;
    },

    async add(input: NewBook): Promise<BookMeta> {
      if (!Number.isInteger(input.pageCount) || input.pageCount < 1) {
        throw new Error('Invalid page count');
      }
      const book = normalize({
        id: crypto.randomUUID(),
        title: input.title.trim() || displayTitle(null, input.fileName),
        fileName: input.fileName,
        addedAt: input.addedAt ?? now(),
        pageCount: input.pageCount,
        lastPage: 1,
        opened: false,
        lastReadAt: 0,
        zoom: 1,
        bookmarks: [],
        cover: input.cover,
      });
      const bytes = new Uint8Array(input.bytes);
      await kv.set(fileKey(book.id), bytes);
      try {
        await kv.set(metaKey(book.id), book);
        await kv.update<string[]>(INDEX_KEY, (ids) => [
          book.id,
          ...(ids ?? []).filter((id) => id !== book.id),
        ]);
      } catch (error) {
        await kv.del(fileKey(book.id));
        await kv.del(metaKey(book.id));
        throw error;
      }
      return normalize(book);
    },

    async remove(id: string): Promise<void> {
      await kv.update<string[]>(INDEX_KEY, (ids) => (ids ?? []).filter((item) => item !== id));
      await kv.del(metaKey(id));
      await kv.del(fileKey(id));
    },

    saveProgress(id: string, page: number) {
      return patch(id, (book) => ({ ...book, lastPage: page, opened: true, lastReadAt: now() }));
    },

    saveZoom(id: string, zoom: number) {
      return patch(id, (book) => ({ ...book, zoom }));
    },

    toggleBookmark(id: string, page: number, snippet = '') {
      return patch(id, (book) => ({
        ...book,
        bookmarks: toggleBookmark(book.bookmarks, page, book.pageCount, { snippet, createdAt: now() }),
      }));
    },

    async getFile(id: string): Promise<Uint8Array | null> {
      const value = await kv.get<unknown>(fileKey(id));
      if (value instanceof Uint8Array) return new Uint8Array(value);
      if (value instanceof ArrayBuffer) return new Uint8Array(value);
      return null;
    },

    async getTheme(): Promise<ThemeName> {
      const settings = await kv.get<{ theme?: unknown }>(SETTINGS_KEY);
      return isTheme(settings?.theme) ? settings.theme : 'dark';
    },

    async setTheme(theme: ThemeName): Promise<void> {
      await kv.set(SETTINGS_KEY, { theme });
    },
  };
}

export function memoryKv(): Kv {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return map.get(key) as T | undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      map.set(key, value);
    },
    async del(key: string): Promise<void> {
      map.delete(key);
    },
    async update<T>(key: string, updater: (current: T | undefined) => T): Promise<void> {
      map.set(key, updater(map.get(key) as T | undefined));
    },
  };
}

function normalize(book: BookMeta): BookMeta {
  const pageCount =
    Number.isFinite(book.pageCount) && book.pageCount >= 1 ? Math.round(book.pageCount) : 1;
  return {
    id: book.id,
    title: typeof book.title === 'string' && book.title.trim() ? book.title.trim() : 'Sem título',
    fileName: typeof book.fileName === 'string' ? book.fileName : '',
    addedAt: Number.isFinite(book.addedAt) ? book.addedAt : 0,
    pageCount,
    lastPage: clampPage(book.lastPage, pageCount),
    opened: Boolean(book.opened),
    lastReadAt: Number.isFinite(book.lastReadAt) && book.lastReadAt > 0 ? book.lastReadAt : 0,
    zoom: clampZoom(book.zoom),
    bookmarks: sanitizeBookmarks(Array.isArray(book.bookmarks) ? book.bookmarks : [], pageCount),
    cover: typeof book.cover === 'string' ? book.cover : '',
  };
}
