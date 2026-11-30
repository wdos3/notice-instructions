import { useState, type ReactNode } from 'react';
import { ChevronDown, Layers } from 'lucide-react';

export function NoticeBundle({
  count,
  retakes,
  readingsDiffer,
  renderVersions,
}: {
  count: number;
  retakes: number;
  readingsDiffer: boolean;
  renderVersions: () => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <details
      className="inbox-related"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <Layers size={17} aria-hidden="true" />
        {count} similar posters
        <ChevronDown className="related-chevron" size={17} aria-hidden="true" />
        <span>
          {retakes
            ? `${retakes} ${retakes === 1 ? 'photo needs' : 'photos need'} checking · `
            : ''}
          {readingsDiffer ? 'Readings differ · compare' : 'View all copies'}
        </span>
      </summary>
      {expanded && (
        <>
          <p>
            Each poster keeps its own photo, reading and progress.
            {readingsDiffer
              ? ' Compare dates and conditions before acting.'
              : ''}
          </p>
          <div className="inbox-list">{renderVersions()}</div>
        </>
      )}
    </details>
  );
}
