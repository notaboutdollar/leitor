import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { BookCover } from './BookCover.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { IconAlert, IconArrowRight, IconPlus, IconTrash, LogoMark } from './Icons.tsx';
import { ThemePicker } from './ThemePicker.tsx';
import type { BookMeta, Library as LibraryApi } from '../lib/libraryStore.ts';
import {
  bookCountLabel,
  continueReading,
  describeOpenError,
  displayTitle,
  progressPercent,
  remainingPagesLabel,
  type ThemeName,
} from '../lib/reading.ts';

type LibraryProps = {
  library: LibraryApi;
  books: BookMeta[] | null;
  storageError: boolean;
  theme: ThemeName;
  onTheme: (theme: ThemeName) => void;
  onBooks: (books: BookMeta[]) => void;
  onOpen: (id: string) => void;
};

export function Library({
  library,
  books,
  storageError,
  theme,
  onTheme,
  onBooks,
  onOpen,
}: LibraryProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const toastTimer = useRef(0);
  const mounted = useRef(true);
  const continueId = useId();
  const shelfId = useId();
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
  const busy = busyLabel !== null;
  const shelfReady = !storageError && books !== null && books.length > 0;
  const empty = !storageError && books?.length === 0;
  const current = shelfReady ? continueReading(books) : null;
  const shelf = shelfReady ? books.filter((book) => book.id !== current?.id) : [];

  function addButton(className: string) {
    return (
      <button
        type="button"
        className={className}
        disabled={busy || storageError}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? <span className="spinner" aria-hidden="true" /> : <IconPlus />}
        {busyLabel ?? (
          <span>
            Adicionar<span className="add-extra"> PDF</span>
          </span>
        )}
      </button>
    );
  }

  return (
    <section
      className="library"
      aria-busy={busy}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="library-scroll">
        <div className="library-inner">
          <header className="library-header">
            <div className="brand">
              <LogoMark className="brand-mark" />
              <div className="brand-text">
                <h1 className="wordmark">Leitor de PDFs</h1>
                <p className="brand-sub">
                  {books === null ? 'Neste aparelho' : `${bookCountLabel(count)} neste aparelho`}
                </p>
              </div>
            </div>
            {!empty && addButton('add')}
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

          <div className="library-body">
            {storageError && (
              <div className="empty is-error">
                <span className="empty-badge" aria-hidden="true">
                  <IconAlert />
                </span>
                <h2 className="empty-title">Não foi possível abrir a biblioteca.</h2>
                <p className="empty-text">
                  O armazenamento deste navegador está bloqueado. Os PDFs precisam ficar neste
                  aparelho.
                </p>
              </div>
            )}

            {!storageError && books === null && (
              <p className="status-line">Abrindo a biblioteca…</p>
            )}

            {empty && (
              <div className="empty">
                <EmptyShelfArt />
                <h2 className="empty-title">Sua estante está vazia</h2>
                <p className="empty-text">
                  Adicione um PDF para começar a ler. No computador, você também pode arrastar o
                  arquivo para cá.
                </p>
                {addButton('add add-large')}
              </div>
            )}

            {current && (
              <section className="continue" aria-labelledby={continueId}>
                <h2 id={continueId} className="eyebrow">
                  Continuar lendo
                </h2>
                <ContinueCard
                  book={current}
                  onOpen={onOpen}
                  onRemove={() => setPending(current)}
                />
              </section>
            )}

            {shelfReady && (
              <section className="shelf" aria-labelledby={shelfId}>
                <h2 id={shelfId} className="section-title">
                  {current ? 'Também na estante' : 'Sua estante'}
                </h2>
                {shelf.length > 0 ? (
                  <ul className="shelf-grid">
                    {shelf.map((book) => (
                      <li key={book.id}>
                        <BookTile book={book} onOpen={onOpen} onRemove={() => setPending(book)} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="shelf-hint">Os próximos PDFs que você adicionar aparecem aqui.</p>
                )}
              </section>
            )}
          </div>

          <footer className="colophon">
            <span className="fleuron" aria-hidden="true" />
            <p className="colophon-label">Tema</p>
            <ThemePicker theme={theme} onTheme={onTheme} variant="labeled" />
            <p className="colophon-note">Seus PDFs ficam só neste aparelho, sem conta e sem nuvem.</p>
          </footer>
        </div>
      </div>

      {dragging && (
        <div className="drop-veil">
          <span className="drop-badge" aria-hidden="true">
            <IconPlus />
          </span>
          <span>Solte para adicionar à biblioteca</span>
        </div>
      )}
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

type BookProps = {
  book: BookMeta;
  onOpen: (id: string) => void;
  onRemove: () => void;
};

function ContinueCard({ book, onOpen, onRemove }: BookProps) {
  const percent = progressPercent(book.lastPage, book.pageCount, book.opened);
  return (
    <article className="hero">
      {book.cover && <img className="hero-glow" src={book.cover} alt="" aria-hidden="true" />}
      <button
        type="button"
        className="hero-open"
        aria-label={`${book.title}, ${percent}% lido`}
        onClick={() => onOpen(book.id)}
      >
        <BookCover title={book.title} src={book.cover} className="hero-cover" />
        <span className="hero-body">
          <span className="hero-title">{book.title}</span>
          <span className="hero-meta">
            Página {book.lastPage} de {book.pageCount}
          </span>
          <span className="hero-progress">
            <span className="meter">
              <span className="meter-fill" style={{ width: `${percent}%` }} />
            </span>
            <span className="hero-pct">{percent}%</span>
          </span>
          <span className="hero-left">{remainingPagesLabel(book.lastPage, book.pageCount)}</span>
          <span className="hero-cta">
            Continuar
            <IconArrowRight />
          </span>
        </span>
      </button>
      <button
        type="button"
        className="remove hero-remove"
        aria-label={`Remover ${book.title}`}
        onClick={onRemove}
      >
        <IconTrash />
      </button>
    </article>
  );
}

function BookTile({ book, onOpen, onRemove }: BookProps) {
  const percent = progressPercent(book.lastPage, book.pageCount, book.opened);
  return (
    <article className="book">
      <button
        type="button"
        className="book-open"
        aria-label={`${book.title}, ${percent}% lido`}
        onClick={() => onOpen(book.id)}
      >
        <BookCover title={book.title} src={book.cover} />
        <span className="meter book-meter" aria-hidden="true">
          <span className="meter-fill" style={{ width: `${percent}%` }} />
        </span>
        <span className="book-title">{book.title}</span>
        <span className="book-meta">{book.opened ? `${percent}%` : 'Novo'}</span>
      </button>
      <button
        type="button"
        className="remove"
        aria-label={`Remover ${book.title}`}
        onClick={onRemove}
      >
        <IconTrash />
      </button>
    </article>
  );
}

function EmptyShelfArt() {
  return (
    <svg className="empty-art" viewBox="0 0 220 150" aria-hidden="true">
      <ellipse className="art-shadow" cx="110" cy="134" rx="78" ry="7" />
      <path
        className="art-stack"
        d="M110 60c-15-9-38-12-63-9v78c25-3 48 0 63 9 15-9 38-12 63-9V51c-25-3-48 0-63 9z"
      />
      <path
        className="art-page"
        d="M110 54c-15-9-38-12-63-9v78c25-3 48 0 63 9V54zM110 54c15-9 38-12 63-9v78c-25-3-48 0-63 9V54z"
      />
      <path
        className="art-line"
        d="M60 66c14-1.6 27 0 38 4.4M60 80c14-1.6 27 0 38 4.4M60 94c14-1.6 27 0 38 4.4M60 108c9-1 18-.4 25 1.4M122 70.4c11-4.4 24-6 38-4.4M122 84.4c11-4.4 24-6 38-4.4M122 98.4c11-4.4 24-6 38-4.4"
      />
      <path className="art-ribbon" d="M144 47.5h9v94l-4.5-5-4.5 5z" />
      <path className="art-spark" d="M40 28v10M35 33h10M184 18v8M180 22h8M176 104v6M173 107h6" />
    </svg>
  );
}

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function hasFiles(event: DragEvent<HTMLElement>): boolean {
  return [...event.dataTransfer.types].includes('Files');
}
