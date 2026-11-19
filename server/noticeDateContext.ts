/** Use the notice reader's local date, independent of the deployment host's timezone. */
export function noticeDateContext(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const number = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)!.value);
  const year = number('year'),
    month = number('month'),
    day = number('day');
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const start = new Date(Date.UTC(year, month - 3, 1));
  start.setUTCDate(
    Math.min(day, new Date(Date.UTC(year, month - 2, 0)).getUTCDate()),
  );
  const postedAfter = start.toISOString().slice(0, 10);
  return {
    year,
    date,
    prompt: `Date context: today is ${date} in Asia/Seoul. The user assumes these notices were posted within the last two calendar months (${postedAfter} through ${date}). This is an assumption about posting, not a limit on when applications, events or courses can occur. Use printed years first, even if they contradict that recency assumption. For an omitted or abbreviated year, consider the printed dates, weekdays, title and schedule together, including a December-to-January rollover. Put a strongly supported likely year only in a separate date_year inference, never in quoted points or confirmed calendar values. If multiple years remain plausible, leave the year unresolved. An omitted year alone is not a conflict, unreadable content or a reason to retake the poster.`,
  };
}
