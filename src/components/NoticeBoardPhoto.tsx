import { CircleAlert, Info, Minus } from 'lucide-react';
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
