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

  it('groups translated title variants when the Korean identity and deadline match', () => {
    const first = overviewFixture();
    first.title = '2027 Neople Intern Recruitment';
    first.points = [
      {
        section: 'context',
        text: 'Game planning internships at Neople',
        source_quote: '2027 네오플 채용연계형 인턴 모집분야 게임기획',
      },
      {
        section: 'deadlines',
        text: 'Apply November 16–30; closes at 11 a.m.',
        source_quote: '모집기간 11.16(월)-30(월) 오전 11시',
      },
      {
        section: 'locations',
        text: 'Jeju or Seoul',
        source_quote: '근무지 제주/서울',
      },
    ];
    const second = structuredClone(first);
    second.title = 'Neople Recruitment-Linked Internship';
    second.points[0].source_quote =
      '네오플 채용연계형 인턴 모집분야 게임기획 근무지 제주/서울';
    second.points.pop();
    expect(groupSimilarNotices([first, second], (value) => value)).toEqual([
      { members: [first, second], readingsDiffer: true },
    ]);
  });

  it('keeps distinct Korean identities apart even if the details use identical boilerplate', () => {
    const first = overviewFixture();
    first.points[3].source_quote +=
      ' 학교 홈페이지에 로그인한 후 신청서를 작성하고 확인 버튼을 눌러서 제출을 완료하세요.';
    const unrelated = structuredClone(first);
    unrelated.points[0].source_quote = '외국인 학생 환영 행사';
    expect(
      groupSimilarNotices([first, unrelated], (value) => value),
    ).toHaveLength(2);
  });

  it('keeps conflicts between source years or cohort numbers separate', () => {
    const first = overviewFixture();
    first.points[0].source_quote = '2026 학생 연구팀 모집 공고';
    first.points[1].source_quote = '5기 모집 — 신청 9월 1일~20일';
    const nextYear = structuredClone(first);
    nextYear.points[0].source_quote = '2027 학생 연구팀 모집 공고';
    const nextCohort = structuredClone(first);
    nextCohort.points[1].source_quote = '6기 모집 — 신청 9월 1일~20일';
    expect(
      groupSimilarNotices([first, nextCohort, nextYear], (value) => value),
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
