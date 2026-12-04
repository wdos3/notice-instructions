import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Layers } from 'lucide-react';

export function NoticeBundle({
  count,
  retakes,
  readingsDiffer,
  openRequest,
  children,
}: {
  count: number;
  retakes: number;
  readingsDiffer: boolean;
  openRequest?: { id: string };
  children: ReactNode;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (openRequest && details.current) details.current.open = true;
  }, [openRequest]);
  return (
    <details
      ref={details}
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
          <div className="inbox-list">{children}</div>
        </>
      )}
    </details>
  );
}
