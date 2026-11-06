import type { Overview } from '../shared/overview';

export function overviewFixture(
  kind: 'research' | 'scholarship' | 'event' = 'research',
): Overview {
  const names = {
    research: 'Student research recruitment',
    scholarship: 'Student scholarship applications',
    event: 'International student welcome session',
  };
  return {
    status: 'readable',
    language: 'ko',
    title: names[kind],
    points: [
      {
        section: 'context',
        text: names[kind],
        source_quote:
          kind === 'research'
            ? '학생 연구 모집'
            : kind === 'scholarship'
              ? '장학금 신청'
              : '외국인 학생 환영 행사',
      },
      {
        section: 'deadlines',
        text: 'Apply September 1–20',
        source_quote: '신청 9월 1일~20일',
      },
      {
        section: 'eligibility',
        text: 'Open to everyone',
        source_quote: '누구나 참여 가능',
      },
      {
        section: 'action_flow',
        text: 'Apply through the student portal',
        source_quote: '학생 포털에서 신청',
      },
    ],
    topics: [
      {
        category:
          kind === 'research'
            ? 'research'
            : kind === 'scholarship'
              ? 'funding'
              : 'events',
        point: 0,
      },
    ],
    audience: {
      levels: [],
      restriction: 'open_to_everyone',
      other_conditions: false,
      point: 2,
    },
    purpose: 'opportunity',
    purpose_point: 0,
    coverage: 'clear',
    follow_up: 'none',
    uncertainties: [],
  };
}
