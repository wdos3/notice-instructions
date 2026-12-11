import { useId, useRef, useState, type Key, type ReactElement } from 'react';
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import type { PosterBounds, PosterOutline } from '../../shared/posters';
import { posterStatuses, type PosterStatus } from '../posterStatus';

export type NumberedPoster = {
  id: string;
  title: string;
  number: number;
  status?: PosterStatus;
};
type BoardPoster = NumberedPoster & {
  bounds: PosterBounds;
  outline?: PosterOutline;
};

const unclassifiedLabel = 'Not yet rated';

function posterLabel(poster: NumberedPoster) {
  const status = poster.status
    ? posterStatuses[poster.status].label
    : unclassifiedLabel;
  return `Poster ${poster.number}: ${poster.title} (${status})`;
}

export function PosterNumbers({
  posters,
  selected,
  onSelect,
}: {
  posters: NumberedPoster[];
  selected?: number;
  onSelect: (id: string, trigger: HTMLButtonElement) => void;
}) {
  if (!posters.length) return null;
  return (
    <div
      className="inbox-poster-numbers"
      role="group"
      aria-label="Posters in this photo"
    >
      {posters.map((poster) => (
        <button
          key={poster.id}
          type="button"
          data-priority={poster.status}
          aria-label={posterLabel(poster)}
          aria-haspopup={selected === undefined ? 'dialog' : undefined}
          aria-current={poster.number === selected ? 'true' : undefined}
          onClick={(event) => onSelect(poster.id, event.currentTarget)}
        >
          {poster.number}
        </button>
      ))}
    </div>
  );
}

export function NoticeBoardLegend({
  showUnclassified,
}: {
  showUnclassified: boolean;
}) {
  return (
    <ul className="inbox-board-legend" aria-label="Poster priorities">
      {showUnclassified && (
        <li className="inbox-legend-unclassified">
          <Clock size={16} aria-hidden="true" />
          {unclassifiedLabel}
        </li>
      )}
      {Object.entries(posterStatuses).map(([status, { Icon, label }]) => (
        <li key={status} data-priority={status}>
          <Icon size={16} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function NoticeBoardGallery({ children }: { children: ReactElement[] }) {
  const navigation = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const railId = useId();
  const [activePhoto, setActivePhoto] = useState<Key | null>(null);
  const count = children.length;
  const current = Math.max(
    0,
    children.findIndex((board) => board.key === activePhoto),
  );

  return (
    <>
      {count > 1 && (
        <div
          ref={navigation}
          className="inbox-board-nav"
          role="group"
          aria-label="Browse board photos"
        >
          <button
            className="inbox-board-nav-button"
            type="button"
            aria-label="Previous photo"
            aria-controls={railId}
            disabled={current === 0}
            onClick={() => setActivePhoto(children[current - 1].key)}
          >
            <ChevronLeft size={19} aria-hidden="true" />
          </button>
          <span aria-live="polite" aria-atomic="true">
            Photo {current + 1} of {count}
          </span>
          <button
            className="inbox-board-nav-button"
            type="button"
            aria-label="Next photo"
            aria-controls={railId}
            disabled={current === count - 1}
            onClick={() => setActivePhoto(children[current + 1].key)}
          >
            <ChevronRight size={19} aria-hidden="true" />
          </button>
        </div>
      )}
      <div
        id={railId}
        className={
          count > 1 ? 'inbox-boards inbox-boards-swipe' : 'inbox-boards'
        }
        onTouchStart={(event) => {
          const touch = event.touches[0];
          touchStart.current =
            event.touches.length === 1 && navigation.current?.offsetWidth
              ? { x: touch.clientX, y: touch.clientY }
              : null;
        }}
        onTouchCancel={() => {
          touchStart.current = null;
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start || event.touches.length) return;
          const touch = event.changedTouches[0];
          const horizontal = touch.clientX - start.x;
          const vertical = touch.clientY - start.y;
          if (
            Math.abs(horizontal) < 40 ||
            Math.abs(horizontal) <= Math.abs(vertical)
          )
            return;
          // A swipe beginning on a priority box must never activate it.
          event.preventDefault();
          const next = current + (horizontal < 0 ? 1 : -1);
          if (next >= 0 && next < count) setActivePhoto(children[next].key);
        }}
      >
        {children.map((board, position) => (
          <div
            className="inbox-board"
            key={board.key}
            data-inactive={position !== current}
          >
            {board}
          </div>
        ))}
      </div>
    </>
  );
}

export function NoticeBoardPhoto({
  url,
  alt,
  posters,
  onSelect,
}: {
  url: string;
  alt: string;
  posters: BoardPoster[];
  onSelect: (id: string, trigger: HTMLButtonElement) => void;
}) {
  return (
    <div className="inbox-board-photo">
      <img src={url} alt={alt} />
      {posters.map((poster) => {
        const { id, bounds, outline, status, number } = poster;
        const frame = outline
          ? {
              left: Math.min(...outline.map(({ x }) => x)),
              top: Math.min(...outline.map(({ y }) => y)),
              right: Math.max(...outline.map(({ x }) => x)),
              bottom: Math.max(...outline.map(({ y }) => y)),
            }
          : bounds;
        const width = frame.right - frame.left;
        const height = frame.bottom - frame.top;
        const points = outline?.map(({ x, y }) => ({
          x: ((x - frame.left) / width) * 100,
          y: ((y - frame.top) / height) * 100,
        }));
        return (
          <button
            key={id}
            type="button"
            className="inbox-poster-region"
            data-priority={status}
            data-outlined={points ? true : undefined}
            aria-label={`Show overview: ${posterLabel(poster)}`}
            aria-haspopup="dialog"
            title={posterLabel(poster)}
            style={{
              left: `${frame.left * 100}%`,
              top: `${frame.top * 100}%`,
              width: `${width * 100}%`,
              height: `${height * 100}%`,
              clipPath:
                points &&
                `polygon(${points.map(({ x, y }) => `${x}% ${y}%`).join(', ')})`,
            }}
            onClick={(event) => onSelect(id, event.currentTarget)}
          >
            {points && (
              <svg
                aria-hidden="true"
                focusable="false"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <polygon
                  points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            <span
              style={
                points && { left: `${points[0].x}%`, top: `${points[0].y}%` }
              }
            >
              {number}
            </span>
          </button>
        );
      })}
    </div>
  );
}
