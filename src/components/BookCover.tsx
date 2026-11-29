import type { SyntheticEvent } from 'react';
import { coverTone, monogram } from '../lib/reading.ts';

type BookCoverProps = {
  title: string;
  src: string;
  className?: string;
};

/** A book-shaped cover: the PDF's first page, or a cloth cover with the title. */
export function BookCover({ title, src, className }: BookCoverProps) {
  return (
    <span className={className ? `cover ${className}` : 'cover'} data-tone={coverTone(title)}>
      {src ? (
        <img src={src} alt="" decoding="async" draggable={false} onLoad={fitCover} />
      ) : (
        <span className="cover-art" aria-hidden="true">
          <span className="cover-monogram">{monogram(title)}</span>
          <span className="cover-rule" />
          <span className="cover-name">{title}</span>
        </span>
      )}
    </span>
  );
}

/** Landscape first pages (slides) are letterboxed instead of cropped. */
function fitCover(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  image.dataset.fit = image.naturalWidth > image.naturalHeight * 1.05 ? 'contain' : 'cover';
}
