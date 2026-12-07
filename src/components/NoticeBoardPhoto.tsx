import { useId, useRef, useState, type Key, type ReactElement } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Info,
  Minus,
} from 'lucide-react';
import type { PosterBounds } from '../../shared/posters';
import { priorityLabels, type PriorityLevel } from '../../shared/priority';

const priorityIcons = {
  important: CircleAlert,
  potential: Info,
  skippable: Minus,
};

export type BoardPoster = {
  id: string;
  title: string;
  bounds: PosterBounds;
  priority: PriorityLevel;
};

export function NoticeBoardLegend() {
  return (
    <ul className="inbox-board-legend" aria-label="Poster priorities">
      {(Object.keys(priorityIcons) as PriorityLevel[]).map((priority) => {
        const Icon = priorityIcons[priority];
        return (
          <li key={priority} data-priority={priority}>
            <Icon size={16} aria-hidden="true" />
            {priorityLabels[priority]}
          </li>
        );
      })}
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
  onSelect: (id: string) => void;
}) {
  return (
    <div className="inbox-board-photo">
      <img src={url} alt={alt} />
      {posters.map(({ id, title, bounds, priority }) => {
        const Icon = priorityIcons[priority];
        return (
          <button
            key={id}
            type="button"
            className="inbox-poster-region"
            data-priority={priority}
            aria-label={`Show overview: ${title} (${priorityLabels[priority]})`}
            title={`${title} · ${priorityLabels[priority]}`}
            style={{
              left: `${bounds.left * 100}%`,
              top: `${bounds.top * 100}%`,
              width: `${(bounds.right - bounds.left) * 100}%`,
              height: `${(bounds.bottom - bounds.top) * 100}%`,
            }}
            onClick={() => onSelect(id)}
          >
            <span>
              <Icon size={16} aria-hidden="true" />
            </span>
          </button>
        );
      })}
    </div>
  );
}
