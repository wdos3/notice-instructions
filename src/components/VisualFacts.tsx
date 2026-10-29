import type { Calendar, Fact } from '../../shared/schema';
import { calendarToken, numericSegments } from '../visualText';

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

export function CalendarVisual({ calendar }: { calendar: Calendar }) {
  if (calendar.kind === 'unknown' || !calendar.dates.length) return null;
  const dates = calendar.dates.map(calendarToken);
  const label =
    calendar.kind === 'alternatives'
      ? 'Alternative dates'
      : calendar.kind === 'range'
        ? 'Date period'
        : calendar.kind === 'month'
          ? 'Month'
          : 'Date';
  return (
    <div
      className={`calendar-visual calendar-${calendar.kind}`}
      role="img"
      aria-label={`${calendar.tentative ? 'Tentative ' : ''}${label}: ${dates.map((date) => date.label).join(calendar.kind === 'alternatives' ? ' or ' : ' to ')}`}
      data-date-kind={calendar.kind}
    >
      {dates.map((date, index) => (
        <div className="calendar-endpoint" key={`${date.key}-${index}`}>
          {index > 0 &&
            (calendar.kind === 'range' ? (
              <span className="calendar-range-line" aria-hidden="true" />
            ) : calendar.kind === 'alternatives' ? (
              <strong className="calendar-or" aria-hidden="true">
                OR
              </strong>
            ) : null)}
          <time dateTime={date.iso ?? undefined} data-calendar-date={date.key}>
            <span className="calendar-month">{date.month}</span>
            {date.day !== null && (
              <strong className="calendar-day">{date.day}</strong>
            )}
            {date.year !== null && (
              <span className="calendar-year">{date.year}</span>
            )}
          </time>
        </div>
      ))}
      {calendar.tentative && <span className="tentative-label">Tentative</span>}
    </div>
  );
}

export function StructuredFact({ fact }: { fact: Fact }) {
  const visual = fact.visual;
  return (
    <>
      {visual?.kind === 'quantity' && (
        <div
          className="quantity-visual"
          aria-label={`${visual.bound} quantity`}
        >
          <small>
            {
              {
                exact: 'Exactly',
                minimum: 'At least',
                maximum: 'Up to',
                range: 'Range',
              }[visual.bound]
            }
          </small>
          <strong>
            {visual.bound === 'range'
              ? `${visual.minimum}–${visual.maximum}`
              : visual.bound === 'maximum'
                ? visual.maximum
                : visual.minimum}
          </strong>
          <span>{visual.unit}</span>
        </div>
      )}
      {visual?.kind === 'thresholds' && (
        <div className="threshold-visual">
          <strong>{visual.match === 'any' ? 'Any one' : 'All required'}</strong>
          <table>
            <caption className="visually-hidden">
              {visual.match === 'any'
                ? 'Meet any one listed threshold'
                : 'Meet all listed thresholds'}
            </caption>
            <thead>
              <tr>
                <th scope="col">Requirement</th>
                <th scope="col">Level / score</th>
              </tr>
            </thead>
            <tbody>
              {visual.items.map((item, index) => (
                <tr key={index}>
                  <th scope="row">{item.label}</th>
                  <td>
                    <span className="threshold-operator">
                      {
                        {
                          minimum: 'At least',
                          maximum: 'At most',
                          exact: 'Exactly',
                        }[item.operator]
                      }
                    </span>{' '}
                    <strong>{item.value}</strong> {item.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="fact-text">
        <NumericText text={fact.text} />
      </p>
    </>
  );
}
