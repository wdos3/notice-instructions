import { describe, expect, it } from 'vitest';
import { groupSimilarNotices } from './noticeGroups';
import { overviewFixture } from '../tests/overviewFixture';

describe('similar poster presentation groups', () => {
  it('groups source-identical readings despite translation and punctuation differences, without mutating them', () => {
    const first = overviewFixture();
    const second = structuredClone(first);
    second.title = 'A different English translation';
    second.points[0].text = 'Different wording for the same source.';
    second.points[0].source_quote = '학생 연구 모집!';
    second.points.reverse();
    const before = structuredClone([first, second]);
    const groups = groupSimilarNotices([first, second], (value) => value);
    expect(groups).toEqual([
      { members: [first, second], readingsDiffer: false },
    ]);
    expect([first, second]).toEqual(before);
  });
  it('bundles similar versions while marking changed dates for comparison', () => {
    const first = overviewFixture();
    const second = structuredClone(first);
    second.points[1].source_quote = '신청 9월 1일~21일';
    second.points[1].text = 'Apply September 1–21';
    const groups = groupSimilarNotices([first, second], (value) => value);
    expect(groups).toHaveLength(1);
    expect(groups[0].readingsDiffer).toBe(true);
  });
  it('does not group different programmes that share boilerplate, or different numbered cohorts', () => {
    expect(
      groupSimilarNotices(
        [overviewFixture(), overviewFixture('event')],
        (value) => value,
      ),
    ).toHaveLength(2);
    const first = overviewFixture();
    const unrelated = overviewFixture('event');
    const nextYear = structuredClone(first);
    first.title = '2026 Student research recruitment';
    nextYear.title = '2027 Student research recruitment';
    expect(
      groupSimilarNotices([first, unrelated, nextYear], (value) => value),
    ).toHaveLength(3);
  });
  it('keeps sparse and unreadable evidence separate instead of grouping on a title alone', () => {
    const first = overviewFixture();
    first.points = first.points.slice(0, 1);
    expect(
      groupSimilarNotices([first, structuredClone(first)], (value) => value),
    ).toHaveLength(2);
  });
  it('can group a self-contained long notice even when its reading is a single paragraph', () => {
    const first = overviewFixture();
    first.points = [
      {
        section: 'context',
        text: 'A complete campus safety notice.',
        source_quote:
          'This complete campus safety notice explains that all students must leave the chemistry laboratory during the scheduled maintenance and follow the marked alternative route.',
      },
    ];
    expect(
      groupSimilarNotices([first, structuredClone(first)], (value) => value),
    ).toHaveLength(1);
  });
  it('flags differing date interpretations even if the quoted text is identical', () => {
    const first = overviewFixture();
    const second = structuredClone(first);
    second.points[1].text = 'Apply September 1–21';
    expect(
      groupSimilarNotices([first, second], (value) => value)[0].readingsDiffer,
    ).toBe(true);
  });
  it('preserves input order and every source when a third poster joins an existing group', () => {
    const one = { id: 'a', overview: overviewFixture() };
    const two = { id: 'b', overview: overviewFixture('event') };
    const three = { id: 'c', overview: overviewFixture() };
    const groups = groupSimilarNotices(
      [one, two, three],
      (item) => item.overview,
    );
    expect(groups.map((group) => group.members.map((item) => item.id))).toEqual(
      [['a', 'c'], ['b']],
    );
  });
});
