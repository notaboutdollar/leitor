import { describe, expect, it } from 'vitest';
import { createLibrary, memoryKv, type BookMeta } from './libraryStore.ts';

function sample(partial: Partial<BookMeta> & Pick<BookMeta, 'title' | 'addedAt'>): BookMeta {
  return {
    id: 'unused',
    fileName: 'a.pdf',
    pageCount: 6,
    lastPage: 1,
    opened: false,
    lastReadAt: 0,
    zoom: 1,
    bookmarks: [],
    cover: '',
    ...partial,
  };
}

describe('library store', () => {
  it('stores the file apart from the shelf and keeps the newest book first', async () => {
    const library = createLibrary(memoryKv());
    const older = new Uint8Array([1, 2, 3]);
    const first = await library.add({
      title: '  Guia  ',
      fileName: 'notas.pdf',
      pageCount: 6,
      cover: 'cover-a',
      bytes: older,
      addedAt: 10,
    });
    const second = await library.add({
      title: 'Atlas',
      fileName: 'atlas.pdf',
      pageCount: 2,
      cover: '',
      bytes: new Uint8Array([9]),
      addedAt: 20,
    });

    expect(first.title).toBe('Guia');
    expect(await library.list()).toMatchObject([{ id: second.id }, { id: first.id }]);
    expect(await library.getFile(first.id)).toEqual(older);
    older[0] = 7;
    expect((await library.getFile(first.id))?.[0]).toBe(1);
  });

  it('saves progress, zoom, and bookmarks without dropping the other fields', async () => {
    const library = createLibrary(memoryKv());
    const book = await library.add({
      title: 'Guia',
      fileName: 'guia.pdf',
      pageCount: 6,
      cover: '',
      bytes: new Uint8Array([1]),
      addedAt: 1,
    });

    expect(await library.saveProgress(book.id, 99)).toMatchObject({ lastPage: 6, opened: true, zoom: 1 });
    expect(await library.saveProgress(book.id, 0)).toMatchObject({ lastPage: 1, opened: true });
    const marked = await library.toggleBookmark(book.id, 2, 'A short note from the page.');
    expect(marked?.bookmarks).toMatchObject([{ page: 2, snippet: 'A short note from the page.' }]);
    expect(marked?.bookmarks[0]?.createdAt).toBeGreaterThan(0);
    const zoomed = await library.saveZoom(book.id, 10);
    expect(zoomed).toMatchObject({ zoom: 3, lastPage: 1, bookmarks: [{ page: 2 }] });
    const moved = await library.saveProgress(book.id, 4);
    expect(moved).toMatchObject({ lastPage: 4, zoom: 3, bookmarks: [{ page: 2 }] });
    expect((await library.toggleBookmark(book.id, 2))?.bookmarks).toEqual([]);
    expect(await library.saveZoom('missing', 2)).toBeNull();
    expect(await library.saveProgress('missing', 2)).toBeNull();
  });

  it('stamps the reading time only when the position is saved', async () => {
    let clock = 1000;
    const library = createLibrary(memoryKv(), () => clock);
    const book = await library.add({
      title: 'Guia',
      fileName: 'guia.pdf',
      pageCount: 6,
      cover: '',
      bytes: new Uint8Array([1]),
    });

    expect(book).toMatchObject({ addedAt: 1000, lastReadAt: 0, opened: false });
    clock = 2000;
    expect(await library.saveProgress(book.id, 3)).toMatchObject({ lastReadAt: 2000, opened: true });
    clock = 3000;
    expect(await library.saveZoom(book.id, 2)).toMatchObject({ lastReadAt: 2000 });
    expect(await library.toggleBookmark(book.id, 3)).toMatchObject({ lastReadAt: 2000 });
  });

  it('removes the book and its file', async () => {
    const library = createLibrary(memoryKv());
    const book = await library.add({
      title: 'Guia',
      fileName: 'guia.pdf',
      pageCount: 3,
      cover: 'c',
      bytes: new Uint8Array([4, 5]),
      addedAt: 1,
    });
    await library.remove(book.id);
    await library.remove('missing');
    expect(await library.get(book.id)).toBeNull();
    expect(await library.getFile(book.id)).toBeNull();
    expect(await library.list()).toEqual([]);
  });

  it('persists a theme and repairs a broken record', async () => {
    const kv = memoryKv();
    const library = createLibrary(kv);
    expect(await library.getTheme()).toBe('dark');
    await library.setTheme('sepia');
    expect(await library.getTheme()).toBe('sepia');
    await kv.set('settings', { theme: 'blue' });
    expect(await library.getTheme()).toBe('dark');

    const broken = sample({
      id: 'bad',
      title: '   ',
      addedAt: 4,
      pageCount: 0,
      lastPage: 9,
      opened: true,
      lastReadAt: Number.NaN,
      zoom: 99,
    });
    await kv.set('book:bad', { ...broken, bookmarks: [4, 1, 1] });
    await kv.set('books', ['bad', 'bad']);
    expect(await library.list()).toEqual([
      {
        id: 'bad',
        title: 'Sem título',
        fileName: 'a.pdf',
        addedAt: 4,
        pageCount: 1,
        lastPage: 1,
        opened: true,
        lastReadAt: 0,
        zoom: 3,
        bookmarks: [{ page: 1, snippet: '', createdAt: 0 }],
        cover: '',
      },
    ]);
  });

  it('rejects an empty document', async () => {
    const library = createLibrary(memoryKv());
    await expect(
      library.add({
        title: 'Vazio',
        fileName: 'vazio.pdf',
        pageCount: 0,
        cover: '',
        bytes: new Uint8Array(),
      }),
    ).rejects.toThrow('Invalid page count');
  });
});
