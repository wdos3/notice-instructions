import { describe, expect, it } from 'vitest';
import {
  groupSimilarNotices,
  supplementalOverviewPoints,
} from './noticeGroups';
import { overviewFixture } from '../tests/overviewFixture';

const workshopIdentity = {
  headline: '지역 기록물 보존 실습',
  organizer: '푸른마을 기록관',
  edition: '2028 하반기 / 12기',
  role: null,
  application_window: '8.5~8.16',
  event_schedule: '8.24 14:00~16:00',
  location: '기록관 실습실',
};

it('adds missing details while keeping competing or already-covered readings in their own sources', () => {
  const primary = overviewFixture();
  const first = overviewFixture();
  const second = overviewFixture();
  first.points[1].text = 'Apply on a different date';
  const venue = {
    section: 'locations' as const,
    text: 'Orientation takes place in the library.',
    source_quote: '도서관에서 오리엔테이션 진행',
  };
  const contact = {
    section: 'contact' as const,
    text: 'Ask the student support office.',
    source_quote: '학생지원 사무실에 문의',
  };
  first.points.push(venue, contact);
  second.points.push(
    {
      ...venue,
      text: 'Orientation takes place in the gym.',
      source_quote: '체육관에서 오리엔테이션 진행',
    },
    contact,
  );
  const merged = supplementalOverviewPoints(
    primary,
    [first, second],
    (item) => item,
  );
  expect(merged).toEqual([{ item: first, point: { ...contact, index: 5 } }]);
});

describe('similar poster presentation groups', () => {
  const workshopText = [
    '2028 하반기 지역 기록물 보존 실습 12기',
    '접수 마감 2028년 8월 16일',
    '훼손된 마을 기록 자료를 안전하게 정리하고 복원하는 방법을 배웁니다',
    '실습에 필요한 자료는 기록관에서 드립니다',
    '참가 신청은 푸른마을 기록관 홈페이지에서 가능합니다',
  ].join('\n');

  it('groups from broad Korean OCR overlap even when the summaries quote different material', () => {
    const first = { overview: overviewFixture(), text: workshopText };
    const second = {
      overview: overviewFixture('event'),
      text: workshopText
        .replace('정리하고', '정리하교')
        .replace('지역 기록물', '지역기록물')
        .split('\n')
        .reverse()
        .join('\n'),
    };
    const items = [first, second];
    expect(groupSimilarNotices(items, (item) => item.overview)).toHaveLength(2);
    expect(
      groupSimilarNotices(items, (item) => item.overview, {
        ocrText: (item) => item.text,
      }),
    ).toEqual([{ members: items, readingsDiffer: true }]);
  });

  it('keeps the original bundle and joins a second bundle when both Paddle readings agree', () => {
    const original = { overview: overviewFixture(), paddle: undefined };
    const samePhoto = { overview: overviewFixture(), paddle: workshopText };
    const differentAngle = {
      overview: overviewFixture('event'),
      paddle: workshopText,
    };
    const items = [original, samePhoto, differentAngle];
    expect(groupSimilarNotices(items, (item) => item.overview)).toHaveLength(2);
    expect(
      groupSimilarNotices(items, (item) => item.overview, {
        fallbackOcrText: (item) => item.paddle,
      }),
    ).toEqual([{ members: items, readingsDiffer: true }]);
    samePhoto.paddle = workshopText.replaceAll('2028', '2029');
    expect(
      groupSimilarNotices(items, (item) => item.overview, {
        fallbackOcrText: (item) => item.paddle,
      }).map(({ members }) => members),
    ).toEqual([[original, samePhoto], [differentAngle]]);
  });

  it('keeps conflicting printed schedules separate when Paddle recognizes matching text', () => {
    const first = overviewFixture();
    const second = overviewFixture('event');
    first.grouping_identity = { ...workshopIdentity, application_window: null };
    second.grouping_identity = {
      ...workshopIdentity,
      application_window: null,
      event_schedule: '8.25 14:00~16:00',
    };
    expect(
      groupSimilarNotices([first, second], (overview) => overview, {
        fallbackOcrText: () => workshopText,
      }),
    ).toHaveLength(2);
  });

  it('matches partial fallback readings with a shared cohort and distinctive lines', () => {
    const common = [
      'University Archive Conservation Workshop',
      '자료 복원 실무 교육 과정 안내',
      '참가자에게 기록물 관리 기초 이론과 실습 도구를 제공합니다',
      '훼손된 기록을 조심스럽게 펴고 종이 보존 상자를 만드는 연습',
      '접수 기간 2028.08.05.',
      '12기 모집',
    ].join('\n');
    const left = `${common}\n종이결을 확인하고 부드러운 솔을 사용해 모래를 털어내는 작업입니다\n면장갑과 도구를 책상 위에 차례대로 준비해 주세요`;
    const right = `${common}\n수강 인원은 사전 심사 결과에 따라 달라질 수 있으며 등록비는 무료입니다\n온도와 습도의 변화에 따라 장비를 점검하는 실습을 진행합니다`;
    const group = (text: string, fallback: boolean) =>
      groupSimilarNotices(
        [
          { text: left, overview: overviewFixture() },
          { text, overview: overviewFixture('event') },
        ],
        (item) => item.overview,
        fallback
          ? { fallbackOcrText: (item) => item.text }
          : { ocrText: (item) => item.text },
      );
    expect(group(right, false)).toHaveLength(2);
    expect(group(right, true)).toHaveLength(1);
    expect(group(right.replace('12기 모집', '13기 모집'), true)).toHaveLength(
      2,
    );
    expect(
      group(right.replace('2028.08.05.', '2028.08.06.'), true),
    ).toHaveLength(2);
  });

  it.each([
    workshopText.replaceAll('2028', '2029'),
    workshopText.replace('12기', '13기'),
    workshopText.replace('8월 16일', '8월 19일'),
    '2028 하반기 지역 기록물 보존 실습 12기',
  ])('keeps unrelated or conflicting OCR readings separate', (text) => {
    expect(
      groupSimilarNotices(
        [
          { overview: overviewFixture(), text: workshopText },
          { overview: overviewFixture('event'), text },
        ],
        (item) => item.overview,
        { ocrText: (item) => item.text },
      ),
    ).toHaveLength(2);
  });

  it('uses an agreed printed edition and schedule when one reading misreads a digit', () => {
    const first = overviewFixture();
    const second = overviewFixture('event');
    first.grouping_identity = { ...workshopIdentity };
    second.grouping_identity = { ...workshopIdentity };
    const items = [
      { overview: first, text: workshopText },
      { overview: second, text: workshopText.replace('12기', '13기') },
    ];
    const group = () =>
      groupSimilarNotices(items, (item) => item.overview, {
        ocrText: (item) => item.text,
      });
    expect(group()).toEqual([{ members: items, readingsDiffer: true }]);
    second.grouping_identity.edition = '2028 하반기 / 13기';
    expect(group()).toHaveLength(2);
  });

  it('uses the printed headline and schedule when summaries quote entirely different lines', () => {
    const first = overviewFixture();
    first.title = 'Local Archives Preservation Workshop';
    first.grouping_identity = workshopIdentity;
    first.points = [
      {
        section: 'context',
        text: 'Learn how to repair damaged community records.',
        source_quote: '훼손된 마을 기록 자료를 손상 없이 복원하는 방법',
      },
    ];
    const second = structuredClone(first);
    second.title = 'Community Records Conservation Session';
    second.grouping_identity!.application_window = '8.5–8.16';
    second.grouping_identity!.event_schedule = '8.24';
    second.points = [
      {
        section: 'benefits',
        text: 'The archive provides materials.',
        source_quote: '실습 재료 무료 제공',
      },
    ];
    expect(groupSimilarNotices([first, second], (value) => value)).toEqual([
      { members: [first, second], readingsDiffer: true },
    ]);
    second.grouping_identity!.event_schedule = '8.24 15:00~17:00';
    expect(groupSimilarNotices([first, second], (value) => value)).toHaveLength(
      2,
    );
  });

  it.each([
    { edition: '2029 하반기 / 12기' },
    { edition: '2028 하반기 / 13기' },
    { role: '영상자료반' },
    { organizer: '시립 기록관' },
  ])(
    'separates same-title notices with conflicting printed identity %j',
    (difference) => {
      const first = overviewFixture();
      first.grouping_identity = { ...workshopIdentity, role: '종이자료반' };
      const second = structuredClone(first);
      Object.assign(second.grouping_identity!, difference);
      expect(
        groupSimilarNotices([first, second], (value) => value),
      ).toHaveLength(2);
    },
  );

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
