import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { IconShelf, IconTrash } from './Icons.tsx';
import type { BookMeta, Library as LibraryApi } from '../lib/libraryStore.ts';
import {
  bookCountLabel,
  describeOpenError,
  displayTitle,
  monogram,
  progressPercent,
} from '../lib/reading.ts';

type LibraryProps = {
  library: LibraryApi;
  books: BookMeta[] | null;
  storageError: boolean;
  onBooks: (books: BookMeta[]) => void;
  onOpen: (id: string) => void;
};

export function Library({ library, books, storageError, onBooks, onOpen }: LibraryProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const toastTimer = useRef(0);
  const mounted = useRef(true);
  const [dragging, setDragging] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, setPending] = useState<BookMeta | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(toastTimer.current);
    };
  }, []);

  function showToast(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      if (mounted.current) setToast(null);
    }, 3800);
  }

  async function importFiles(files: File[]) {
    const pdfs = files.filter(isPdf);
    const skipped = files.length - pdfs.length;
    if (pdfs.length === 0) {
      showToast('Só é possível adicionar arquivos PDF.');
      return;
    }
    const { loadPdf, readTitle, releasePdf, renderCover } = await import('../lib/pdf.ts');
    const errors: string[] = [];
    for (const [index, file] of pdfs.entries()) {
      if (!mounted.current) return;
      setBusyLabel(pdfs.length > 1 ? `Importando ${index + 1} de ${pdfs.length}…` : 'Importando…');
      let doc: Awaited<ReturnType<typeof loadPdf>> | null = null;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        doc = await loadPdf(bytes);
        let cover = '';
        try {
          cover = await renderCover(doc);
        } catch {
          cover = '';
        }
        await library.add({
          title: displayTitle(await readTitle(doc), file.name),
          fileName: file.name,
          pageCount: doc.numPages,
          cover,
          bytes,
        });
      } catch (error) {
        errors.push(describeOpenError(error, file.name));
      } finally {
        if (doc) await releasePdf(doc);
      }
    }
    if (!mounted.current) return;
    setBusyLabel(null);
    onBooks(await library.list());
    if (errors.length > 0) showToast(errors[0] ?? 'Não foi possível abrir o PDF.');
    else if (skipped > 0) showToast('Alguns arquivos foram ignorados porque não são PDF.');
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length > 0) void importFiles(files);
  }

  function onDragEnter(event: DragEvent<HTMLElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth.current += 1;
    setDragging(true);
  }

  function onDragOver(event: DragEvent<HTMLElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function onDragLeave() {
    depth.current -= 1;
    if (depth.current <= 0) {
      depth.current = 0;
      setDragging(false);
    }
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    void importFiles([...event.dataTransfer.files]);
  }

  async function confirmRemove() {
    if (!pending) return;
    const id = pending.id;
    setPending(null);
    await library.remove(id);
    if (!mounted.current) return;
    onBooks(await library.list());
  }

  const count = books?.length ?? 0;

  return (
    <section
      className="library"
      aria-busy={busyLabel !== null}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="library-inner">
        <header className="library-header">
          <div className="brand">
            <span className="mark" aria-hidden="true">
              <IconShelf />
            </span>
            <div>
              <h1>Leitor</h1>
              <p>{books === null ? 'Neste aparelho' : `${bookCountLabel(count)} neste aparelho`}</p>
            </div>
          </div>
          <button
            type="button"
            className="add"
            disabled={busyLabel !== null || storageError}
            onClick={() => inputRef.current?.click()}
          >
            {busyLabel ?? 'Adicionar PDF'}
          </button>
          <input
            ref={inputRef}
            className="file-input"
            type="file"
            accept="application/pdf,.pdf"
            multiple
            tabIndex={-1}
            aria-hidden="true"
            onChange={onInputChange}
          />
        </header>
        <div className="shelf">
          {storageError && (
            <div className="empty">
              <h2>Não foi possível abrir a biblioteca.</h2>
              <p>O armazenamento deste navegador está bloqueado. Os PDFs precisam ficar neste aparelho.</p>
            </div>
          )}
          {!storageError && books === null && <p className="status-line">Abrindo a biblioteca…</p>}
          {!storageError && books?.length === 0 && (
            <div className="empty">
              <h2>Sua biblioteca está vazia</h2>
              <p>Toque em Adicionar PDF. No computador, arraste um arquivo para cá.</p>
            </div>
          )}
          {!storageError && books && books.length > 0 && (
            <ul className="grid">
              {books.map((book) => {
                const percent = progressPercent(book.lastPage, book.pageCount, book.opened);
                return (
                  <li key={book.id}>
                    <article className="book">
                      <button
                        type="button"
                        className="open"
                        aria-label={`${book.title}, ${percent}% lido`}
                        onClick={() => onOpen(book.id)}
                      >
                        <span className="cover">
                          {book.cover ? (
                            <img src={book.cover} alt="" />
                          ) : (
                            <span className="monogram">{monogram(book.title)}</span>
                          )}
                        </span>
                        <span className="book-title">{book.title}</span>
                        <span className="progress" aria-hidden="true">
                          <span className="track">
                            <span className="fill" style={{ width: `${percent}%` }} />
                          </span>
                          <span className="pct">{percent}%</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="remove"
                        aria-label={`Remover ${book.title}`}
                        onClick={() => setPending(book)}
                      >
                        <IconTrash />
                      </button>
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      {dragging && <div className="drop-veil">Solte para adicionar à biblioteca</div>}
      {toast && (
        <p className="toast" role="status">
          {toast}
        </p>
      )}
      {pending && (
        <ConfirmDialog
          title="Remover este livro?"
          body={`“${pending.title}” será apagado deste aparelho, com o progresso e os marcadores.`}
          confirmLabel="Remover"
          onConfirm={() => void confirmRemove()}
          onCancel={() => setPending(null)}
        />
      )}
    </section>
  );
}

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function hasFiles(event: DragEvent<HTMLElement>): boolean {
  return [...event.dataTransfer.types].includes('Files');
}
