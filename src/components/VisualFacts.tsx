import { calendarDate, numericSegments } from '../visualText';

export function NumericText({ text }: { text: string }) {
  return numericSegments(text).map((segment, index) =>
    segment.numeric ? (
      <mark data-numeric-value={segment.text} key={index}>
        {segment.text}
      </mark>
    ) : (
      segment.text
    ),
  );
}

export function CalendarVisual({
  start,
  end,
}: {
  start: string | null;
  end: string | null;
}) {
  const first = calendarDate(start);
  const last = calendarDate(end);
  const dates =
    first && last && first.iso !== last.iso
      ? [first, last]
      : [first || last].filter((date) => date !== null);
  if (!dates.length) return null;
  return (
    <div className="calendar-visual" aria-hidden="true">
      {dates.map((date, index) => (
        <div className="calendar-endpoint" key={date.iso}>
          {index > 0 && <span className="calendar-range-line" />}
          <time dateTime={date.iso} data-calendar-date={date.iso}>
            <span className="calendar-month">{date.month}</span>
            <strong className="calendar-day">{date.day}</strong>
            <span className="calendar-year">{date.year}</span>
          </time>
        </div>
      ))}
    </div>
  );
}
