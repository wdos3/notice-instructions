import { describe, expect, it } from 'vitest';
import {
  calendarDate,
  calendarToken,
  numericSegments,
  samePresentationText,
} from './visualText';

describe('source-faithful visual text', () => {
  it('keeps unprinted years and days unavailable in calendar tokens', () => {
    expect(calendarToken({ year: null, month: 11, day: 19 })).toEqual({
      key: '11-19',
      iso: null,
      year: null,
      month: 'Nov',
      day: 19,
      label: 'Nov 19',
    });
    expect(calendarToken({ year: 2026, month: 11, day: null })).toEqual({
      key: '2026-11',
      iso: '2026-11',
      year: '2026',
      month: 'Nov',
      day: null,
      label: 'Nov, 2026',
    });
  });
  it('only considers whole-text differences in case, whitespace and terminal punctuation redundant', () => {
    expect(samePresentationText('Submit the form', '  submit THE form. ')).toBe(
      true,
    );
    expect(samePresentationText('Apply', 'Apply by September 20.')).toBe(false);
    expect(samePresentationText('GPA 3.0', 'GPA 30')).toBe(false);
    expect(
      samePresentationText(
        'Maximum ₩300,000 per person',
        '₩300,000 per person',
      ),
    ).toBe(false);
    expect(samePresentationText('Submit A + B', 'Submit A or B')).toBe(false);
  });

  it('emphasizes exact numeric expressions without changing their surrounding conditions', () => {
    const text =
      '2–5 students; maximum ₩300,000/person in two installments. 5% cashback, max ₩50,000/person per month. ₩5,000 by draw after shop use.';
    const segments = numericSegments(text);
    expect(segments.map((segment) => segment.text).join('')).toBe(text);
    expect(
      segments
        .filter((segment) => segment.numeric)
        .map((segment) => segment.text),
    ).toEqual(['2–5 students', '₩300,000', '5%', '₩50,000', '₩5,000']);
    expect(
      numericSegments('GPA 3.0, USD 120.50; 4 documents')
        .filter((segment) => segment.numeric)
        .map((segment) => segment.text),
    ).toEqual(['3.0', 'USD 120.50', '4 documents']);
  });

  it('keeps Korean source strings and identifiers intact', () => {
    const text = '팀 2–5명, 1인당 최대 300,000원. ID S20261012';
    expect(
      numericSegments(text)
        .map((segment) => segment.text)
        .join(''),
    ).toBe(text);
    expect(
      numericSegments('S20261012').filter((segment) => segment.numeric),
    ).toHaveLength(0);
  });

  it('only supplies a calendar for a complete real ISO date and retains its explicit year', () => {
    expect(calendarDate('2026-09-14')).toEqual({
      iso: '2026-09-14',
      year: '2026',
      month: 'Sep',
      day: 14,
    });
    expect(calendarDate('0009-01-01')?.year).toBe('0009');
    for (const invalid of [
      null,
      'September 14',
      '09-14',
      '2026-02-29',
      '2026-13-01',
    ])
      expect(calendarDate(invalid)).toBeNull();
    expect(calendarDate('2028-02-29')?.day).toBe(29);
  });
});
