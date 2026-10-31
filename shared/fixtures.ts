import {
  analysisSchema,
  normalizeAnalysis,
  type Analysis,
  type Fact,
} from './schema.js';

export function fact(text: string, source_quote: string): Fact {
  const hash = Array.from(`${text}:${source_quote}`).reduce(
    (value, character) =>
      Math.imul(value ^ character.codePointAt(0)!, 16777619) >>> 0,
    2166136261,
  );
  return {
    id: `fact-${hash.toString(16)}`,
    text,
    source_quote,
    certainty: 'confirmed',
    reason: null,
    stage: null,
    visual: null,
  };
}

function base(title: string, original: string, type: string): Analysis {
  return analysisSchema.parse({
    status: 'readable',
    document: {
      title_original: original,
      title_english: title,
      organization: 'Example University (synthetic)',
      document_type: type,
    },
    summary: '',
    language: { detected: 'ko', output: 'en' },
    quality: { assessment: 'good', issues: [] },
    action_flow: [],
    action_groups: [],
    action_links: [],
    priority_signals: [],
    deadlines: [],
    locations: [],
    eligibility: [],
    requirements: [],
    documents_required: [],
    benefits: [],
    warnings: [],
    contact: {
      department: null,
      phone: null,
      email: null,
      website: null,
      method: null,
    },
    additional_information: [],
    extracted_information: [],
    uncertainties: [],
  });
}

const research = base(
  'Build a student research team',
  '학생 연구팀 모집',
  'Research recruitment',
);
research.summary =
  'Form a team, choose a topic, and apply for student research support.';
research.action_groups = [
  {
    id: 'research-application',
    title: 'Apply for research support',
    relationship: 'sequence',
  },
];
research.action_flow = [
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'research-action-1',
    step: 1,
    group_id: 'research-application',
    title: 'Check eligibility',
    instruction: 'You must be an enrolled undergraduate student.',
    icon: 'users',
    importance: 'normal',
    source_quotes: ['대상: 재학 중인 학부생'],
    certainty: 'confirmed',
    reason: null,
  },
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'research-action-2',
    step: 2,
    group_id: 'research-application',
    title: 'Form a team',
    instruction: 'Make a team of 2–5 students and choose your research topic.',
    icon: 'users',
    importance: 'normal',
    source_quotes: ['팀 구성: 2~5명', '연구 주제는 자유 선택'],
    certainty: 'confirmed',
    reason: null,
  },
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'research-action-3',
    step: 3,
    group_id: 'research-application',
    title: 'Prepare documents',
    instruction:
      'Complete the application, research plan, and personal information consent form.',
    icon: 'document',
    importance: 'normal',
    source_quotes: ['제출 서류: 신청서, 연구계획서, 개인정보 수집·이용 동의서'],
    certainty: 'confirmed',
    reason: null,
  },
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'research-action-4',
    step: 4,
    group_id: 'research-application',
    title: 'Submit online',
    instruction: 'Submit through S Plus by September 20 at 17:00.',
    icon: 'send',
    importance: 'critical',
    source_quotes: ['S Plus 온라인 제출', '2026년 8월 24일~9월 20일 17:00'],
    certainty: 'confirmed',
    reason: null,
  },
];
research.deadlines = [
  {
    label: 'Application period',
    id: 'research-period',
    calendar: {
      kind: 'range',
      dates: [
        { year: 2026, month: 8, day: 24 },
        { year: 2026, month: 9, day: 20 },
      ],
      time_text: 'closes at 17:00',
      tentative: false,
    },
    display_text: 'August 24 – September 20, 2026 · closes at 17:00',
    importance: 'critical',
    source_quote: '2026년 8월 24일~9월 20일 17:00',
    certainty: 'confirmed',
    reason: null,
  },
];
research.eligibility = [
  fact('Enrolled undergraduate students', '대상: 재학 중인 학부생'),
];
research.requirements = [fact('2–5 students per team', '팀 구성: 2~5명')];
research.requirements[0].visual = {
  kind: 'quantity',
  minimum: 2,
  maximum: 5,
  bound: 'range',
  unit: 'students per team',
};
research.documents_required = [
  fact('Application form', '신청서'),
  fact('Research plan', '연구계획서'),
  fact(
    'Personal information collection and use consent form',
    '개인정보 수집·이용 동의서',
  ),
];
research.action_links = [
  {
    action_id: 'research-action-1',
    section: 'eligibility',
    fact_id: research.eligibility[0].id,
    source_quote: '대상: 재학 중인 학부생',
    certainty: 'confirmed',
    reason: null,
  },
  {
    action_id: 'research-action-2',
    section: 'requirements',
    fact_id: research.requirements[0].id,
    source_quote: '팀 구성: 2~5명',
    certainty: 'confirmed',
    reason: null,
  },
  ...research.documents_required.map((document) => ({
    action_id: 'research-action-3',
    section: 'documents_required' as const,
    fact_id: document.id,
    source_quote: '제출 서류: 신청서, 연구계획서, 개인정보 수집·이용 동의서',
    certainty: 'confirmed' as const,
    reason: null,
  })),
  {
    action_id: 'research-action-4',
    section: 'deadlines',
    fact_id: research.deadlines[0].id,
    source_quote: '2026년 8월 24일~9월 20일 17:00',
    certainty: 'confirmed',
    reason: null,
  },
];
research.benefits = [
  fact(
    'Up to KRW 500,000 in research support per selected team',
    '선정 팀당 연구비 최대 50만원 지원',
  ),
];
research.benefits[0].visual = {
  kind: 'quantity',
  minimum: null,
  maximum: 500000,
  bound: 'maximum',
  unit: 'KRW per selected team',
};
research.warnings = [
  fact('Late submissions are not accepted.', '마감 후 접수 불가'),
];
research.contact.department = fact(
  'Student Research Office',
  '문의: 학생연구지원실',
);

const scholarship = base(
  'Apply for the study support scholarship',
  '학업 지원 장학금 신청 안내',
  'Scholarship',
);
scholarship.summary =
  'Check the scholarship conditions and submit your documents to the student office.';
scholarship.action_groups = [
  {
    id: 'scholarship-application',
    title: 'Apply for the scholarship',
    relationship: 'sequence',
  },
];
scholarship.action_flow = [
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'scholarship-action-1',
    step: 1,
    group_id: 'scholarship-application',
    title: 'Check the conditions',
    instruction: 'You must be enrolled and have a GPA of at least 3.0.',
    icon: 'search',
    importance: 'normal',
    source_quotes: ['재학생, 평균 평점 3.0 이상'],
    certainty: 'confirmed',
    reason: null,
  },
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'scholarship-action-2',
    step: 2,
    group_id: 'scholarship-application',
    title: 'Prepare documents',
    instruction: 'Prepare your transcript and scholarship application form.',
    icon: 'document',
    importance: 'normal',
    source_quotes: ['성적증명서 및 장학금 신청서 제출'],
    certainty: 'confirmed',
    reason: null,
  },
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'scholarship-action-3',
    step: 3,
    group_id: 'scholarship-application',
    title: 'Submit to the office',
    instruction:
      'Submit in person at the Student Affairs Office. Check the deadline in the original notice first.',
    icon: 'location',
    importance: 'critical',
    source_quotes: ['학생지원팀 방문 접수'],
    certainty: 'confirmed',
    reason: null,
  },
];
scholarship.deadlines = [
  {
    label: 'Application deadline',
    id: 'scholarship-deadline',
    calendar: {
      kind: 'month',
      dates: [{ year: null, month: 10, day: null }],
      time_text: null,
      tentative: false,
    },
    display_text: 'October · day unreadable',
    importance: 'critical',
    source_quote: '신청 마감: 10월 [가려짐]일',
    certainty: 'uncertain',
    reason:
      'The deadline day is covered by glare. Do not rely on a guessed date; ask the Student Affairs Office.',
  },
];
scholarship.eligibility = [
  fact(
    'Enrolled students with a GPA of at least 3.0',
    '재학생, 평균 평점 3.0 이상',
  ),
];
scholarship.eligibility[0].visual = {
  kind: 'thresholds',
  match: 'all',
  items: [{ label: 'GPA', value: 3, unit: 'GPA', operator: 'minimum' }],
};
scholarship.locations = [
  {
    label: 'Submit documents in person',
    ...fact('Student Affairs Office', '학생지원팀 방문 접수'),
  },
];
scholarship.documents_required = [
  fact('Transcript', '성적증명서'),
  fact('Scholarship application form', '장학금 신청서'),
];
scholarship.action_links = [
  {
    action_id: 'scholarship-action-1',
    section: 'eligibility',
    fact_id: scholarship.eligibility[0].id,
    source_quote: '재학생, 평균 평점 3.0 이상',
    certainty: 'confirmed',
    reason: null,
  },
  ...scholarship.documents_required.map((document) => ({
    action_id: 'scholarship-action-2',
    section: 'documents_required' as const,
    fact_id: document.id,
    source_quote: '성적증명서 및 장학금 신청서 제출',
    certainty: 'confirmed' as const,
    reason: null,
  })),
];
scholarship.benefits = [
  fact('KRW 300,000 per selected student', '선정 학생에게 30만원 지급'),
];
scholarship.warnings = [
  fact(
    'Students already receiving this scholarship cannot apply again.',
    '동일 장학금 수혜자는 중복 신청 불가',
  ),
];
scholarship.contact.department = fact(
  'Student Affairs Office',
  '문의: 학생지원팀',
);

const event = base(
  'Join the international student welcome session',
  '유학생 환영 행사 참가 신청',
  'Event announcement',
);
event.summary =
  'Register online, then attend the welcome session in the student hall.';
event.action_groups = [
  {
    id: 'welcome-session',
    title: 'Join the welcome session',
    relationship: 'sequence',
  },
];
event.action_flow = [
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'event-action-1',
    step: 1,
    group_id: 'welcome-session',
    title: 'Register online',
    instruction: 'Complete the online registration form by October 8.',
    icon: 'edit',
    importance: 'critical',
    source_quotes: ['온라인 신청서 작성', '신청 마감: 2026년 10월 8일'],
    certainty: 'confirmed',
    reason: null,
  },
  {
    attach_to_action_id: null,
    attachment_source_quote: null,
    participation: 'required',
    condition: null,
    stage: null,
    id: 'event-action-2',
    step: 2,
    group_id: 'welcome-session',
    title: 'Attend the session',
    instruction: 'Come to Student Hall, Room 201, on October 12 at 14:00.',
    icon: 'location',
    importance: 'normal',
    source_quotes: ['행사: 2026년 10월 12일 14:00', '장소: 학생회관 201호'],
    certainty: 'confirmed',
    reason: null,
  },
];
event.deadlines = [
  {
    label: 'Register by',
    id: 'event-registration',
    calendar: {
      kind: 'single',
      dates: [{ year: 2026, month: 10, day: 8 }],
      time_text: null,
      tentative: false,
    },
    display_text: 'October 8, 2026 · closing time is not stated',
    importance: 'critical',
    source_quote: '신청 마감: 2026년 10월 8일',
    certainty: 'confirmed',
    reason: null,
  },
  {
    label: 'Event',
    id: 'event-session',
    calendar: {
      kind: 'single',
      dates: [{ year: 2026, month: 10, day: 12 }],
      time_text: '14:00',
      tentative: false,
    },
    display_text: 'October 12, 2026 · 14:00',
    importance: 'normal',
    source_quote: '행사: 2026년 10월 12일 14:00',
    certainty: 'confirmed',
    reason: null,
  },
];
event.eligibility = [fact('International students', '대상: 유학생')];
event.locations = [
  {
    label: 'Welcome session',
    ...fact('Student Hall, Room 201', '장소: 학생회관 201호'),
  },
];
event.action_links = [
  {
    action_id: 'event-action-1',
    section: 'deadlines',
    fact_id: event.deadlines[0].id,
    source_quote: '신청 마감: 2026년 10월 8일',
    certainty: 'confirmed',
    reason: null,
  },
  {
    action_id: 'event-action-2',
    section: 'deadlines',
    fact_id: event.deadlines[1].id,
    source_quote: '행사: 2026년 10월 12일 14:00',
    certainty: 'confirmed',
    reason: null,
  },
  {
    action_id: 'event-action-2',
    section: 'locations',
    fact_id: event.locations[0].id,
    source_quote: '장소: 학생회관 201호',
    certainty: 'confirmed',
    reason: null,
  },
];
event.warnings = [
  fact('Registration is limited to the first 40 participants.', '선착순 40명'),
];
event.benefits = [fact('Participation is free.', '참가비 무료')];
event.contact.department = fact('International Office', '문의: 국제교류팀');
event.contact.email = fact(
  'international@example.edu',
  'international@example.edu',
);
event.contact.website = fact(
  'https://example.edu/welcome',
  'https://example.edu/welcome',
);

for (const analysis of [research, scholarship, event]) {
  analysis.priority_signals = [
    {
      kind: 'opportunity',
      fact_ids: [],
      action_ids: analysis.action_flow.map((action) => action.id),
      source_quote: analysis.document.title_original!,
      certainty: 'confirmed',
      reason: null,
    },
  ];
}

// These are authored metadata for the explicitly synthetic notices, not API results.
const demoEvidence = (item: Pick<Fact, 'id' | 'source_quote'>) => ({
  item_keys: [`fact:${item.id}`],
  source_quote: item.source_quote,
  certainty: 'confirmed' as const,
  reason: null,
});
research.relevance = {
  topic_scope: 'whole_notice',
  topics: [
    { category: 'research', ...demoEvidence(research.benefits[0]) },
    { category: 'funding', ...demoEvidence(research.benefits[0]) },
  ],
  audience: {
    levels: ['undergraduate'],
    scope: 'whole_notice',
    restriction: 'only_listed_levels',
    other_conditions: true,
    ...demoEvidence(research.eligibility[0]),
  },
  opportunity: {
    kind: 'optional_only',
    item_keys: [`action:${research.action_flow[3].id}`],
    source_quote: research.action_flow[3].source_quotes[0],
    certainty: 'confirmed',
    reason: null,
  },
  funding: demoEvidence(research.benefits[0]),
};
scholarship.relevance = {
  topic_scope: 'whole_notice',
  topics: [
    { category: 'funding', ...demoEvidence(scholarship.eligibility[0]) },
  ],
  audience: {
    levels: [],
    scope: 'whole_notice',
    restriction: 'unknown',
    other_conditions: true,
    ...demoEvidence(scholarship.eligibility[0]),
  },
  opportunity: {
    kind: 'optional_only',
    item_keys: [`action:${scholarship.action_flow[0].id}`],
    source_quote: scholarship.action_flow[0].source_quotes[0],
    certainty: 'confirmed',
    reason: null,
  },
  funding: demoEvidence(scholarship.benefits[0]),
};
event.relevance = {
  topic_scope: 'whole_notice',
  topics: [{ category: 'events', ...demoEvidence(event.deadlines[1]) }],
  audience: {
    levels: [],
    scope: 'whole_notice',
    restriction: 'unknown',
    other_conditions: true,
    ...demoEvidence(event.eligibility[0]),
  },
  opportunity: {
    kind: 'optional_only',
    item_keys: [`action:${event.action_flow[0].id}`],
    source_quote: event.action_flow[0].source_quotes[0],
    certainty: 'confirmed',
    reason: null,
  },
  funding: null,
};

export const demos = [
  {
    id: 'research',
    title: 'Research recruitment',
    description: 'A team application with documents and funding.',
    image_url: '/demos/research.svg',
    analysis: normalizeAnalysis(research),
  },
  {
    id: 'scholarship',
    title: 'Scholarship notice',
    description: 'Eligibility, support, and an uncertain deadline.',
    image_url: '/demos/scholarship.svg',
    analysis: normalizeAnalysis(scholarship),
  },
  {
    id: 'event',
    title: 'Welcome event',
    description: 'Registration and attendance, with no required documents.',
    image_url: '/demos/event.svg',
    analysis: normalizeAnalysis(event),
  },
];

export function getDemo(id: string) {
  return demos.find((demo) => demo.id === id);
}
