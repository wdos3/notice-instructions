// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demos, fact } from '../shared/fixtures';
import { normalizeAnalysis, type AnalysisResult } from '../shared/schema';
import {
  ContactCard,
  DeadlineCard,
  DocumentChecklist,
  ExtractedInformation,
  InstructionFlow,
  InstructionStep,
  InstructionResult,
  UncertaintyNotice,
} from './components/Instructions';
import { safeContactLink } from './contact';
import { classifyNotice } from '../shared/priority';
import { blankProfile } from '../shared/profile';

describe('personal relevance explanation checks', () => {
  it('shows unresolved preference constraints separately from the matched category', () => {
    const profile = blankProfile();
    profile.goals = [
      {
        label: 'Research in Daejeon after 6 pm',
        category: 'research',
        preference: 'priority',
        keywords: [],
        requires_funding: false,
      },
    ];
    profile.unresolved = ['Daejeon and after 6 pm need manual review.'];
    render(
      <InstructionResult
        result={{ analysis: demos[0].analysis, debug: null, synthetic: true }}
        profile={profile}
        debugEnabled={false}
      />,
    );
    const banner = screen.getByRole('note', { name: 'Notice importance' });
    expect(banner).toHaveTextContent('partial match');
    expect(
      banner.querySelector('.classification-reason'),
    ).not.toHaveTextContent('Daejeon');
    expect(banner.querySelector('summary')).toHaveTextContent(
      'Checks still needed (1)',
    );
    banner.querySelector('details')!.open = true;
    expect(within(banner).getByText(profile.unresolved[0])).toBeVisible();
  });
  it('makes the specific failed source evidence check available beside the level', () => {
    const result = {
        analysis: structuredClone(demos[0].analysis),
        debug: null,
        synthetic: true,
      },
      profile = blankProfile();
    profile.categories.research = 'priority';
    result.analysis.relevance!.topics[0].source_quote =
      'An unsupported headline';
    render(
      <InstructionResult
        result={result}
        profile={profile}
        debugEnabled={false}
      />,
    );
    const banner = screen.getByRole('note', { name: 'Notice importance' });
    expect(banner).toHaveTextContent('Needs check');
    expect(banner.querySelector('li')).toHaveTextContent(
      'Topic: Research opportunities: The quotation does not occur',
    );
  });
});

function expandNoticeDetails() {
  document
    .querySelectorAll<HTMLDetailsElement>(
      '.notice-details, .compact-uncertainty > details',
    )
    .forEach((details) => {
      details.open = true;
    });
}

afterEach(cleanup);

describe('source-backed visual instructions', () => {
  it('shows a prerequisite while keeping participation optional', () => {
    const analysis = structuredClone(demos[0].analysis);
    const action = analysis.action_flow[0];
    action.participation = 'optional';
    action.condition = 'After visiting a participating store';
    action.source_quotes = ['업소 이용 후 만족도 조사 참여 시'];
    render(
      <InstructionStep action={normalizeAnalysis(analysis).action_flow[0]} />,
    );
    expect(screen.getByText('Optional', { exact: true })).toBeVisible();
    expect(screen.getByText(action.condition, { exact: true })).toBeVisible();
  });
  it('renders a partially specified range without supplying the missing endpoint year', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.deadlines[0].calendar.dates[1].year = null;
    const { container } = render(
      <DeadlineCard items={normalizeAnalysis(analysis).deadlines} />,
    );
    expect(container.querySelectorAll('.calendar-year')).toHaveLength(1);
    expect(container.querySelectorAll('time')[0]).toHaveAttribute('datetime');
    expect(container.querySelectorAll('time')[1]).not.toHaveAttribute(
      'datetime',
    );
    expect(container.querySelector('.calendar-range-line')).toBeInTheDocument();
    expect(container).toHaveTextContent(analysis.deadlines[0].display_text);
  });
  it('omits sections that do not exist and retains all source sections when the extra extraction list is empty', () => {
    const result: AnalysisResult = {
      analysis: demos[2].analysis,
      debug: null,
      synthetic: true,
    };
    render(<InstructionResult result={result} debugEnabled={false} />);
    expect(
      screen.queryByRole('heading', { name: 'Documents to prepare' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Requirements' }),
    ).not.toBeInTheDocument();
    expect(
      document.querySelector('.notice-detail-sections') as HTMLElement,
    ).toHaveTextContent('Student Hall, Room 201');
    expect(
      screen.getByText('유학생 환영 행사 참가 신청', { selector: 'dd' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/온라인 신청서 작성/)).toBeInTheDocument();
    expect(screen.queryByText('Developer details')).not.toBeInTheDocument();
  });

  it('keeps an uncertain deadline visibly flagged and outside the confident deadline card', () => {
    render(
      <InstructionResult
        result={{ analysis: demos[1].analysis, debug: null, synthetic: true }}
        debugEnabled={false}
      />,
    );
    expandNoticeDetails();
    expect(
      screen.getByRole('complementary', { name: 'Uncertainties' }),
    ).toHaveTextContent('The deadline day is covered by glare');
    expect(
      within(
        document.querySelector('.decision-highlights') as HTMLElement,
      ).queryByRole('heading', { name: 'Deadlines & dates' }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('October · day unreadable')).toHaveLength(2);
    expect(
      within(document.querySelector('.notice-detail-sections') as HTMLElement)
        .getByRole('heading', { name: 'Locations' })
        .closest('section'),
    ).toHaveTextContent('Student Affairs Office');
    expect(
      within(
        document.querySelector('.decision-highlights') as HTMLElement,
      ).queryByText('October · day unreadable'),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('Needs review').length).toBeGreaterThan(0);
  });

  it('shows confirmed actions without implying a complete ordered sequence across an uncertain step', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.action_flow[1].certainty = 'uncertain';
    analysis.action_flow[1].reason = 'Team requirements are unreadable.';
    const { container } = render(
      <InstructionFlow
        actions={analysis.action_flow}
        groups={analysis.action_groups}
      />,
    );
    expect(screen.getByText(/Sequence needs review/)).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Form a team' }),
    ).not.toBeInTheDocument();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    expect(container.querySelectorAll('.step-number')).toHaveLength(0);
  });

  it('handles an entirely uncertain action flow and empty instructions', () => {
    const actions = structuredClone(demos[2].analysis.action_flow).map(
      (item) => ({ ...item, certainty: 'uncertain' as const }),
    );
    const { rerender } = render(<InstructionFlow actions={actions} />);
    expect(screen.getByText('No confirmed actions found.')).toBeInTheDocument();
    rerender(<InstructionFlow actions={[]} />);
    expect(screen.getByText('No confirmed actions found.')).toBeInTheDocument();
  });

  it('renders long instruction strings as text and keeps them inside a wrapping card', () => {
    const action = {
      ...demos[2].analysis.action_flow[0],
      instruction: 'A'.repeat(1600),
    };
    const { container } = render(<InstructionFlow actions={[action]} />);
    expect(screen.getByText('A'.repeat(1600))).toBeInTheDocument();
    expect(container.querySelectorAll('.instruction-step')).toHaveLength(1);
  });

  it('escapes model strings and only creates safe contact links', () => {
    const contact = structuredClone(demos[2].analysis.contact);
    contact.website!.text = 'javascript:alert(1)';
    contact.department!.text = '<img src=x onerror=alert(1)>';
    const { container } = render(<ContactCard contact={contact} />);
    expect(
      screen.getByText('<img src=x onerror=alert(1)>'),
    ).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      'mailto:international@example.edu',
    );
  });

  it('supports preparing documents with interactive checkboxes', () => {
    render(<DocumentChecklist items={demos[0].analysis.documents_required} />);
    const checkbox = screen.getByRole('checkbox', { name: 'Application form' });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
  });

  it('keeps Korean source quotes and uncertain supporting facts inspectable', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.eligibility[0].certainty = 'uncertain';
    analysis.eligibility[0].reason = 'Enrollment condition is not clear.';
    const normalized = normalizeAnalysis(analysis);
    render(
      <>
        <UncertaintyNotice analysis={normalized} />
        <ExtractedInformation analysis={normalized} />
      </>,
    );
    expect(
      screen.getAllByText('대상: 재학 중인 학부생').length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText('Needs review').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('complementary', { name: 'Uncertainties' }),
    ).toHaveTextContent('Enrollment condition is not clear.');
  });
});

describe('compact notice reading and complete supporting information', () => {
  it('keeps funding conditions visible and flags a withheld numeric visual for source review', () => {
    const analysis = structuredClone(demos[0].analysis);
    const benefit = analysis.benefits[0];
    benefit.text =
      'Up to KRW 300,000 per person; the second installment requires a results report.';
    benefit.source_quote = '1인당 최대 30만원, 2차는 결과보고서 제출자';
    benefit.visual = {
      kind: 'quantity',
      minimum: 0,
      maximum: 300000,
      bound: 'maximum',
      unit: 'KRW per person',
    };
    const { container } = render(
      <InstructionResult
        result={{
          analysis: normalizeAnalysis(analysis),
          debug: null,
          synthetic: false,
        }}
        debugEnabled={false}
        originalUrl="/source.png"
      />,
    );
    expect(
      within(screen.getByRole('region', { name: 'At a glance' })).getByRole(
        'link',
        { name: benefit.text },
      ),
    ).toHaveTextContent(benefit.text);
    expect(
      container.querySelector('.benefit-card .quantity-visual'),
    ).toBeNull();
    expect(
      screen.getByRole('note', { name: 'Notice importance' }),
    ).toHaveTextContent('Needs check');
    fireEvent.click(container.querySelector('.compact-uncertainty summary')!);
    expect(
      screen.getByRole('complementary', { name: 'Uncertainties' }),
    ).toHaveTextContent('inconsistent bounds and was withheld');
  });
  it('starts with one classification and collapsed task controls without empty importance sections', () => {
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[0].analysis, debug: null, synthetic: true }}
        debugEnabled={false}
      />,
    );
    expect(
      screen.getByRole('note', { name: 'Notice importance' }),
    ).toHaveTextContent('Important');
    expect(
      container.querySelectorAll('.notice-classification .importance-badge'),
    ).toHaveLength(1);
    expect(
      container.querySelectorAll('details.classification-reason'),
    ).toHaveLength(0);
    expect(container.querySelector('[data-question]')).toBeNull();
    expect(container.querySelector('.priority-groups')).toBeNull();
    expect(
      screen.getByText('Check requirements', { selector: 'summary span' }),
    ).toBeVisible();
    expect(
      screen.getByRole('checkbox', { name: 'Research plan', hidden: true }),
    ).not.toBeVisible();
    expect(screen.getByRole('link', { name: 'Steps & contact' })).toBeVisible();
  });

  it('omits empty detail controls and never calls an empty notice safe to skip', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.action_flow = [];
    analysis.action_groups = [];
    analysis.action_links = [];
    analysis.priority_signals = [];
    analysis.deadlines = [];
    analysis.locations = [];
    analysis.eligibility = [];
    analysis.requirements = [];
    analysis.documents_required = [];
    analysis.benefits = [];
    analysis.warnings = [];
    analysis.additional_information = [];
    analysis.extracted_information = [];
    analysis.uncertainties = [];
    analysis.contact = {
      department: null,
      phone: null,
      email: null,
      website: null,
      method: null,
    };
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(
      container.querySelector('.notice-detail-sections'),
    ).toBeEmptyDOMElement();
    expect(
      screen.queryByRole('region', { name: 'At a glance' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Notice importance' })).toHaveClass(
      'importance-potential',
    );
    expect(container.querySelectorAll('[data-priority]')).toHaveLength(0);
  });

  it('keeps every canonical fact exactly once in the reading view and all decisions inspectable', () => {
    const analysis = demos[0].analysis;
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    const facts = [
      ...analysis.deadlines,
      ...analysis.locations,
      ...analysis.eligibility,
      ...analysis.requirements,
      ...analysis.documents_required,
      ...analysis.benefits,
      ...analysis.warnings,
      ...analysis.additional_information,
      ...analysis.extracted_information,
      ...Object.values(analysis.contact).filter((item) => item !== null),
    ];
    for (const item of facts) {
      const anchors = [...container.querySelectorAll('[id]')].filter((node) =>
        node.id.endsWith(`-fact-${item.id}`),
      );
      expect(anchors, item.id).toHaveLength(1);
      expect(anchors[0]).toHaveTextContent(
        'display_text' in item ? item.display_text : item.text,
      );
    }
    expect(
      [...container.querySelectorAll('[data-decision-key]')]
        .map((node) => node.getAttribute('data-decision-key'))
        .sort(),
    ).toEqual(Object.keys(classifyNotice(analysis).items).sort());
    const groups = container.querySelectorAll(
      '.classification-details [data-rule]',
    );
    expect(groups.length).toBeLessThan(
      Object.keys(classifyNotice(analysis).items).length,
    );
  });

  it('opens requirements from a related action link and preserves source evidence and progress', ({
    onTestFinished,
  }) => {
    vi.setSystemTime(new Date('2026-09-01T12:00:00+09:00'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const analysis = structuredClone(demos[0].analysis);
    const item = analysis.documents_required[0];
    analysis.action_links = [
      {
        action_id: analysis.action_flow[0].id,
        fact_id: item.id,
        section: 'documents_required',
        source_quote: item.source_quote,
        certainty: 'confirmed',
        reason: null,
      },
    ];
    const onChange = vi.fn();
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
        checkedDocumentIds={[item.id]}
        onDocumentProgressChange={onChange}
        originalUrl="/source.png"
      />,
    );
    fireEvent.click(container.querySelector('.next-action')!);
    const link =
      container.querySelector<HTMLAnchorElement>('.action-context a')!;
    fireEvent.click(link);
    const target = document.getElementById(link.hash.slice(1))!;
    expect(target.closest('details')).toHaveAttribute('open');
    expect(target).toHaveFocus();
    expect(screen.getByRole('checkbox', { name: item.text })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: item.text }));
    expect(onChange).toHaveBeenCalledWith([]);
    fireEvent.click(
      within(target).getByRole('button', {
        name: `Check source: ${item.text}`,
      }),
    );
    expect(
      within(screen.getByRole('dialog')).getByText(item.source_quote),
    ).toBeVisible();
  });

  it('keeps a questions-only channel and source image without inventing an application method', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.action_flow = [];
    analysis.action_groups = [];
    analysis.action_links = [];
    analysis.priority_signals = [];
    const method = fact(
      'Use the recruitment-site Q&A board for questions.',
      '문의방법: 채용 사이트 문의 게시판',
    );
    analysis.contact = {
      department: null,
      phone: null,
      email: null,
      website: null,
      method,
    };
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
        originalUrl="/source.png"
      />,
    );
    expandNoticeDetails();
    expect(screen.getByText('Questions / support')).toBeVisible();
    const list = container.querySelector('.contact-list')!;
    expect(within(list as HTMLElement).queryByRole('link')).toBeNull();
    expect(container.querySelector('.instruction-step')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Check source: Questions / support' }),
    );
    expect(
      within(screen.getByRole('dialog')).getByText(method.source_quote),
    ).toBeVisible();
    expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute(
      'src',
      '/source.png',
    );
  });

  it('keeps uncertain contacts and locations out of confident cards and actionable links', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.contact.email!.certainty = 'uncertain';
    analysis.contact.email!.reason = 'The address is covered by glare.';
    analysis.locations[0].certainty = 'uncertain';
    analysis.locations[0].reason = 'The room is unreadable.';
    const { container } = render(
      <InstructionResult
        result={{
          analysis: normalizeAnalysis(analysis),
          debug: null,
          synthetic: false,
        }}
        debugEnabled={false}
      />,
    );
    expect(
      screen.getByRole('note', { name: 'Notice importance' }),
    ).toHaveTextContent('Needs check');
    expect(
      container.querySelector('.compact-uncertainty > details > summary'),
    ).toBeVisible();
    expandNoticeDetails();
    expect(
      container.querySelector('.contact-list a[href^="mailto:"]'),
    ).toBeNull();
    expect(container.querySelector('.location-card')).toBeNull();
    const review = screen.getByRole('complementary', { name: 'Uncertainties' });
    expect(review).toHaveTextContent('The room is unreadable.');
    expect(review).toHaveTextContent('The address is covered by glare.');
    expect(container.querySelector('[data-priority="skippable"]')).toBeNull();
  });

  it('keeps only supported background in the collapsed green section', () => {
    const analysis = structuredClone(demos[2].analysis);
    const background = fact('Programme founded in 1995.', '1995년 설립');
    analysis.additional_information = [background];
    analysis.priority_signals = [
      {
        kind: 'background',
        fact_ids: [background.id],
        action_ids: [],
        source_quote: background.source_quote,
        certainty: 'confirmed',
        reason: null,
      },
    ];
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    const details = container.querySelector<HTMLDetailsElement>(
      'details.importance-skippable',
    )!;
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(details.querySelector('summary')!);
    expect(details.querySelector('.fact-text')).toHaveTextContent(
      background.text,
    );
    expect(details.querySelector('.fact-text')).toBeVisible();
    expect(
      container.querySelector('[data-priority="skippable"]'),
    ).toHaveTextContent(background.text);
  });

  it('shows critical dates before other dates without dropping remaining dates', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.deadlines = [
      { ...analysis.deadlines[0], id: 'normal-date', importance: 'normal' },
      { ...analysis.deadlines[1], id: 'critical-date', importance: 'critical' },
    ];
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(
      screen.getByRole('region', { name: 'At a glance' }),
    ).toHaveTextContent(analysis.deadlines[1].display_text);
    expect(
      container.querySelector('.notice-detail-sections [id$="-normal-date"]'),
    ).toHaveTextContent(analysis.deadlines[0].display_text);
  });
});

describe('source-supported action groups', () => {
  it('adds arrows and numbers only within an explicitly sequential group', () => {
    const actions = demos[0].analysis.action_flow
      .slice(0, 2)
      .map((action) => ({ ...action, group_id: 'apply' }));
    const { container } = render(
      <InstructionFlow
        actions={actions}
        groups={[
          {
            id: 'apply',
            title: 'Submit an application',
            relationship: 'sequence',
          },
        ]}
      />,
    );
    const group = container.querySelector('[data-group-id="apply"]')!;
    expect(group).toHaveAttribute('data-relationship', 'sequence');
    expect(group.querySelectorAll('.step-arrow')).toHaveLength(1);
    expect(
      [...group.querySelectorAll('.step-number')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['01', '02']);
    expect(group.querySelector('ol')).not.toBeNull();
  });

  it('separates independent activities from sequential activities without connecting them', () => {
    const source = demos[0].analysis.action_flow;
    const actions = source.map((action, index) => ({
      ...action,
      group_id: index < 2 ? 'options' : 'registration',
    }));
    const { container } = render(
      <InstructionFlow
        actions={actions}
        groups={[
          {
            id: 'options',
            title: 'Independent activities',
            relationship: 'independent',
          },
          {
            id: 'registration',
            title: 'Registration process',
            relationship: 'sequence',
          },
        ]}
      />,
    );
    const independent = screen.getByRole('region', {
      name: 'Independent activities',
    });
    const sequential = screen.getByRole('region', {
      name: 'Registration process',
    });
    expect(independent.querySelectorAll('.step-arrow')).toHaveLength(0);
    expect(independent.querySelectorAll('.step-number')).toHaveLength(0);
    expect(independent.querySelector('ul')).not.toBeNull();
    expect(sequential.querySelectorAll('.step-arrow')).toHaveLength(1);
    expect(
      container.querySelectorAll('.flow-section > .step-arrow'),
    ).toHaveLength(0);
    expect(screen.getByText('Separate actions')).toBeInTheDocument();
  });

  it('supports a group actually named ungrouped alongside null actions without collapsing their containers', () => {
    const source = demos[0].analysis.action_flow;
    const actions = [
      { ...source[0], group_id: 'ungrouped' },
      { ...source[1], group_id: null },
    ];
    const { container } = render(
      <InstructionFlow
        actions={actions}
        groups={[
          {
            id: 'ungrouped',
            title: 'Named activity',
            relationship: 'independent',
          },
        ]}
      />,
    );
    expect(
      container.querySelector('[data-group-id="ungrouped"]'),
    ).toHaveTextContent('Named activity');
    expect(container.querySelector('[data-group-id=""]')).toHaveTextContent(
      'Other actions',
    );
    expect(container.querySelectorAll('.instruction-step')).toHaveLength(2);
  });

  it('keeps unrelated activities in distinct titled containers without suggesting a sequence', () => {
    const groups = Array.from({ length: 5 }, (_, index) => ({
      id: `activity-${index}`,
      title: `Activity ${index + 1}`,
      relationship: 'independent' as const,
    }));
    const actions = groups.map((group, index) => ({
      ...demos[0].analysis.action_flow[0],
      id: `independent-action-${index}`,
      step: index + 1,
      group_id: group.id,
    }));
    const { container } = render(
      <InstructionFlow actions={actions} groups={groups} />,
    );
    const nodes = [...container.querySelectorAll<HTMLElement>('.action-group')];
    expect(nodes).toHaveLength(5);
    for (const group of groups)
      expect(
        screen.getByRole('region', { name: group.title }),
      ).toBeInTheDocument();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
  });
});

describe('contact URL policy', () => {
  it('allows only HTTP(S), well-formed email addresses, and phone numbers', () => {
    expect(safeContactLink('website', 'https://example.edu/apply')).toBe(
      'https://example.edu/apply',
    );
    expect(safeContactLink('website', 'data:text/html,evil')).toBeNull();
    expect(
      safeContactLink('website', 'https://user:password@example.edu'),
    ).toBeNull();
    expect(safeContactLink('email', 'student@example.edu')).toBe(
      'mailto:student@example.edu',
    );
    expect(
      safeContactLink('email', 'student@example.edu?body=evil'),
    ).toBeNull();
    expect(safeContactLink('phone', '+82 (2) 1234-5678')).toBe(
      'tel:+82212345678',
    );
    expect(safeContactLink('phone', 'Call us')).toBeNull();
  });
});

describe('concise visual reading', () => {
  it('shows an exact shared condition once and references it from each conditional step', () => {
    const actions = demos[0].analysis.action_flow.slice(0, 3).map((action) => ({
      ...action,
      participation: 'conditional' as const,
      condition: 'If selected for this stage',
      importance: 'normal' as const,
    }));
    const { container, rerender } = render(
      <InstructionFlow
        actions={actions}
        groups={demos[0].analysis.action_groups}
      />,
    );
    const condition = container.querySelector('.shared-condition')!;
    expect(condition).toHaveTextContent('If selected for this stage');
    expect(container.querySelectorAll('.action-condition')).toHaveLength(0);
    for (const step of container.querySelectorAll('.instruction-step'))
      expect(step).toHaveAttribute('aria-describedby', condition.id);
    rerender(
      <InstructionFlow
        actions={actions.map((action, index) =>
          index === 1
            ? { ...action, condition: 'Only after a separate invitation' }
            : action,
        )}
        groups={demos[0].analysis.action_groups}
      />,
    );
    expect(container.querySelector('.shared-condition')).toBeNull();
    expect(container.querySelectorAll('.action-condition')).toHaveLength(3);
  });
  it('preserves categorical language grades without numeric coercion or letter reordering', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.eligibility = [
      {
        ...fact(
          'Meet any one: FLEX 2B or higher, or OPIc IM3 or higher.',
          'FLEX 2B 이상 또는 OPIc IM3 이상',
        ),
        visual: {
          kind: 'thresholds',
          match: 'any',
          items: [
            { label: 'FLEX', value: '2B', unit: 'grade', operator: 'minimum' },
            { label: 'OPIc', value: 'IM3', unit: 'grade', operator: 'minimum' },
          ],
        },
      },
    ];
    render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    const table = screen.getByRole('table');
    expect(within(table).getByRole('row', { name: /FLEX/ })).toHaveTextContent(
      'At least 2B grade',
    );
    expect(within(table).getByRole('row', { name: /OPIc/ })).toHaveTextContent(
      'At least IM3 grade',
    );
    expect(table).not.toHaveTextContent('3 IM');
    expect(table).not.toHaveTextContent('2 B');
  });

  it('keeps later-stage descriptions expandable without folding required or critical instructions', () => {
    const action = {
      ...demos[0].analysis.action_flow[0],
      participation: 'conditional' as const,
      importance: 'normal' as const,
      condition: 'If selected',
      stage: 'Interview',
      instruction: 'Discuss your experience and bring the requested documents.',
    };
    const { container, rerender } = render(<InstructionStep action={action} />);
    expect(screen.getByText('If selected')).toBeVisible();
    expect(screen.getByText('Interview')).toBeVisible();
    expect(screen.getByText(action.instruction)).not.toBeVisible();
    fireEvent.click(screen.getByText('Stage details'));
    expect(screen.getByText(action.instruction)).toBeVisible();
    rerender(
      <InstructionStep action={{ ...action, importance: 'critical' }} />,
    );
    expect(container.querySelector('.stage-description')).toBeNull();
    expect(screen.getByText(action.instruction)).toBeVisible();
    rerender(
      <InstructionStep action={{ ...action, participation: 'required' }} />,
    );
    expect(container.querySelector('.stage-description')).toBeNull();
    expect(screen.getByText(action.instruction)).toBeVisible();
  });

  it('attaches interview documents to the supported stage instead of placing them after the health check', () => {
    const source = demos[0].analysis.action_flow;
    const actions = [
      { ...source[0], id: 'apply', title: 'Apply' },
      { ...source[1], id: 'interview', title: 'Interview', stage: 'Interview' },
      { ...source[2], id: 'health', title: 'Health check' },
      {
        ...source[3],
        id: 'interview-documents',
        title: 'Bring interview documents',
        instruction: 'Bring the original certificate.',
        stage: 'Interview',
        attach_to_action_id: 'interview',
        attachment_source_quote: '면접 시 원본 증명서 지참',
      },
    ];
    const { container } = render(
      <InstructionFlow
        actions={actions}
        groups={demos[0].analysis.action_groups}
      />,
    );
    const parent = container.querySelector('[data-action-id="interview"]')!;
    const child = container.querySelector(
      '[data-action-id="interview-documents"]',
    )!;
    expect(parent).toContainElement(child as HTMLElement);
    expect(parent).toHaveTextContent('Bring the original certificate.');
    expect(container.querySelectorAll('.instruction-flow > li')).toHaveLength(
      3,
    );
    expect(child.querySelector('.step-number')).toBeNull();
    expect(child.querySelector('.step-arrow')).toBeNull();
    expect(
      container.querySelector('[data-action-id="health"]'),
    ).not.toContainElement(child as HTMLElement);
  });

  it('does not attach missing, uncertain, or cyclic parent relationships or create arrows for them', () => {
    const base = structuredClone(demos[0].analysis.action_flow.slice(0, 2));
    const actions = [
      {
        ...base[0],
        attach_to_action_id: base[1].id,
        attachment_source_quote: 'Explicit attachment',
      },
      {
        ...base[1],
        attach_to_action_id: base[0].id,
        attachment_source_quote: 'Explicit attachment',
      },
    ];
    const { container, rerender } = render(
      <InstructionFlow
        actions={actions}
        groups={demos[0].analysis.action_groups}
      />,
    );
    expect(container.querySelector('.attached-actions')).toBeNull();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    expect(container.querySelectorAll('.instruction-flow > li')).toHaveLength(
      2,
    );
    rerender(
      <InstructionFlow
        actions={[
          {
            ...base[0],
            attach_to_action_id: 'missing',
            attachment_source_quote: 'Explicit attachment',
          },
          base[1],
        ]}
        groups={demos[0].analysis.action_groups}
      />,
    );
    expect(container.querySelector('.attached-actions')).toBeNull();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    rerender(
      <InstructionFlow
        actions={[
          { ...base[0], certainty: 'uncertain' },
          {
            ...base[1],
            attach_to_action_id: base[0].id,
            attachment_source_quote: 'Explicit attachment',
          },
        ]}
        groups={demos[0].analysis.action_groups}
      />,
    );
    expect(container.querySelector('.attached-actions')).toBeNull();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    rerender(
      <InstructionFlow
        actions={[
          {
            ...base[0],
            attach_to_action_id: 'missing',
            attachment_source_quote: 'Explicit attachment',
          },
          {
            ...base[1],
            attach_to_action_id: base[0].id,
            attachment_source_quote: 'Explicit child attachment',
          },
        ]}
        groups={demos[0].analysis.action_groups}
      />,
    );
    expect(container.querySelector('.attached-actions')).toBeNull();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
  });
  it('renders either dates without a period connector or an invented year', () => {
    const item = {
      ...demos[2].analysis.deadlines[0],
      calendar: {
        kind: 'alternatives' as const,
        dates: [
          { year: null, month: 11, day: 19 },
          { year: null, month: 11, day: 20 },
        ],
        time_text: null,
        tentative: false,
      },
      display_text: 'November 19 or 20; year not stated.',
    };
    const { container } = render(<DeadlineCard items={[item]} />);
    expect(
      screen.getByRole('img', { name: 'Alternative dates: Nov 19 or Nov 20' }),
    ).toBeInTheDocument();
    expect(screen.getByText('OR')).toBeInTheDocument();
    expect(container.querySelector('.calendar-range-line')).toBeNull();
    expect(container.querySelector('.calendar-year')).toBeNull();
    expect(screen.getByText(item.display_text)).toBeVisible();
  });

  it('labels optional and conditional branches without solid sequence arrows', () => {
    const actions = structuredClone(demos[0].analysis.action_flow.slice(0, 3));
    actions[1].participation = 'optional';
    actions[2].participation = 'conditional';
    actions[2].condition = 'If selected after review';
    const { container } = render(
      <InstructionFlow
        actions={actions}
        groups={demos[0].analysis.action_groups}
      />,
    );
    expect(screen.getByText('Optional')).toBeVisible();
    expect(screen.getByText('Conditional')).toBeVisible();
    expect(screen.getByText('If selected after review')).toBeVisible();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    expect(
      container.querySelectorAll('.step-branch .step-number'),
    ).toHaveLength(0);
  });

  it('shows typed quantities and any-one score requirements while keeping qualifications visible', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.eligibility = [
      {
        ...fact(
          'Meet any one language threshold; certificate must still be valid.',
          '어학 성적 중 하나',
        ),
        visual: {
          kind: 'thresholds',
          match: 'any',
          items: [
            { label: 'TOEIC', value: 700, unit: 'points', operator: 'minimum' },
            { label: 'TOEFL', value: 79, unit: 'points', operator: 'minimum' },
          ],
        },
      },
    ];
    analysis.benefits = [
      {
        ...fact(
          'Up to ₩300,000 per person; second installment requires a report.',
          '1인당 최대 30만원',
        ),
        visual: {
          kind: 'quantity',
          minimum: null,
          maximum: 300000,
          unit: 'KRW per person',
          bound: 'maximum',
        },
      },
    ];
    render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expandNoticeDetails();
    expect(screen.getByRole('table')).toHaveTextContent(
      'TOEICAt least 700 points',
    );
    expect(screen.getByText('Any one')).toBeVisible();
    expect(
      within(
        document.querySelector('.notice-detail-sections') as HTMLElement,
      ).getByText(analysis.eligibility[0].text),
    ).toBeVisible();
    expect(
      document.querySelector('.benefit-card .fact-text'),
    ).toHaveTextContent(analysis.benefits[0].text);
  });

  it('uses stable document identities for externally stored progress', () => {
    const items = demos[0].analysis.documents_required;
    const update = vi.fn();
    const { rerender } = render(
      <DocumentChecklist
        items={items}
        checkedIds={[items[0].id]}
        onCheckedIdsChange={update}
      />,
    );
    expect(screen.getByRole('checkbox', { name: items[0].text })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: items[1].text }));
    expect(update).toHaveBeenCalledWith([items[0].id, items[1].id]);
    rerender(
      <DocumentChecklist
        items={[...items].reverse()}
        checkedIds={[items[0].id]}
        onCheckedIdsChange={update}
      />,
    );
    expect(screen.getByRole('checkbox', { name: items[0].text })).toBeChecked();
  });

  it('locks document progress during an explicit save without losing checked state', () => {
    const items = demos[0].analysis.documents_required;
    const { rerender } = render(
      <DocumentChecklist
        items={items}
        checkedIds={[items[0].id]}
        progressDisabled
      />,
    );
    expect(screen.getByRole('checkbox', { name: items[0].text })).toBeChecked();
    for (const checkbox of screen.getAllByRole('checkbox'))
      expect(checkbox).toBeDisabled();
    rerender(
      <DocumentChecklist
        items={items}
        checkedIds={[items[0].id]}
        progressDisabled={false}
      />,
    );
    expect(screen.getByRole('checkbox', { name: items[0].text })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: items[0].text })).toBeChecked();
  });

  it('opens the exact source quote and photo close to the chosen fact with zoom controls', () => {
    const analysis = demos[0].analysis;
    render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
        originalUrl="/mock-original.png"
      />,
    );
    expandNoticeDetails();
    fireEvent.click(
      screen.getByRole('button', {
        name: `Check source: ${analysis.deadlines[0].label}`,
      }),
    );
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(analysis.deadlines[0].source_quote),
    ).toBeVisible();
    expect(within(dialog).getByRole('img')).toHaveAttribute(
      'src',
      '/mock-original.png',
    );
    fireEvent.change(within(dialog).getByRole('slider'), {
      target: { value: '250' },
    });
    expect(within(dialog).getByRole('img')).toHaveStyle({ width: '250%' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close source' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the next action without opening unrelated background', ({
    onTestFinished,
  }) => {
    vi.setSystemTime(new Date('2026-09-01T12:00:00+09:00'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[0].analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    const next = container.querySelector<HTMLAnchorElement>('.next-action')!;
    const target = document.getElementById(next.hash.slice(1))!;
    expect(target).not.toBeVisible();
    fireEvent.click(next);
    expect(target).toBeVisible();
    expect(target).toHaveFocus();
    expect(
      container.querySelector('.classification-details'),
    ).not.toHaveAttribute('open');
  });
  it('removes an exact repeated action sentence but keeps distinct conditions and its complete source view', () => {
    const action = {
      ...demos[0].analysis.action_flow[0],
      title: 'Submit the form',
      instruction: 'submit THE form.',
    };
    const { container, rerender } = render(<InstructionStep action={action} />);
    expect(
      screen.getByRole('heading', { name: 'Submit the form' }),
    ).toBeInTheDocument();
    expect(
      container.querySelector(`[data-action-id="${action.id}"] > p`),
    ).toBeNull();
    rerender(
      <InstructionStep
        action={{
          ...action,
          instruction:
            'Submit the form by September 20; late applications are not accepted.',
        }}
      />,
    );
    expect(container.querySelector('.instruction-step > p')).toHaveTextContent(
      'Submit the form by September 20; late applications are not accepted.',
    );
    const analysis = structuredClone(demos[0].analysis);
    analysis.action_flow = [action];
    analysis.action_links = [];
    rerender(<ExtractedInformation analysis={analysis} />);
    expect(screen.getByText(/submit THE form\./)).toBeInTheDocument();
  });

  it('shows exact date endpoints and the complete time and early-ending conditions alongside the calendar', () => {
    const item = {
      ...demos[2].analysis.deadlines[0],
      calendar: {
        kind: 'range' as const,
        dates: [
          { year: 2026, month: 9, day: 14 },
          { year: 2026, month: 11, day: 30 },
        ],
        time_text: '09:00–18:00 KST',
        tentative: false,
      },
      display_text:
        'September 14–November 30, 2026 · 09:00–18:00 KST; ends when the budget is exhausted.',
    };
    const { container, rerender } = render(<DeadlineCard items={[item]} />);
    expect(
      [...container.querySelectorAll('time[data-calendar-date]')].map((node) =>
        node.getAttribute('datetime'),
      ),
    ).toEqual(['2026-09-14', '2026-11-30']);
    expect(screen.getByText(item.display_text)).toBeVisible();
    rerender(
      <DeadlineCard
        items={[
          {
            ...item,
            calendar: {
              kind: 'unknown',
              dates: [],
              time_text: null,
              tentative: false,
            },
            display_text: 'September 14–November 30; year unreadable.',
          },
        ]}
      />,
    );
    expect(container.querySelector('.calendar-visual')).toBeNull();
    expect(
      screen.getByText('September 14–November 30; year unreadable.'),
    ).toBeVisible();
    rerender(
      <DeadlineCard
        items={[
          {
            ...item,
            calendar: {
              ...item.calendar,
              kind: 'single',
              dates: [item.calendar.dates[0]],
            },
          },
        ]}
      />,
    );
    expect(container.querySelectorAll('time')).toHaveLength(1);
  });

  it('keeps benefit and document phases visible with exact numeric emphasis and no list slicing', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.benefits = [
      fact(
        'Maximum ₩300,000/person in two installments; second payment only for results-report submitters.',
        '1인당 최대 30만원',
      ),
      fact(
        '5% cashback, max ₩50,000/person per month; ₩5,000 voucher by draw after shop use.',
        '5% 캐시백',
      ),
    ];
    analysis.documents_required = Array.from({ length: 5 }, (_, index) =>
      fact(
        index === 4
          ? 'Results report — required for second payment, not the initial application.'
          : `Application document ${index + 1}`,
        `서류 ${index + 1}`,
      ),
    );
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expandNoticeDetails();
    const extra = container.querySelector('.instruction-result')!;
    expect(extra).toHaveTextContent(analysis.benefits[0].text);
    expect(extra).toHaveTextContent(analysis.benefits[1].text);
    expect(
      [...extra.querySelectorAll('.benefit-card mark[data-numeric-value]')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['₩300,000', '5%', '₩50,000', '₩5,000']);
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
    expect(
      screen.getByRole('checkbox', {
        name: 'Results report — required for second payment, not the initial application.',
      }),
    ).toBeInTheDocument();
    for (const node of container.querySelectorAll('.fact-tile'))
      expect(node.querySelector('svg')).not.toBeNull();
  });

  it('attaches only confirmed source relationships to the correct complete visible detail', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.action_links = [
      {
        action_id: analysis.action_flow[0].id,
        section: 'eligibility',
        fact_id: analysis.eligibility[0].id,
        source_quote: '지원 대상 확인',
        certainty: 'confirmed',
        reason: null,
      },
      {
        action_id: analysis.action_flow[3].id,
        section: 'deadlines',
        fact_id: analysis.deadlines[0].id,
        source_quote: '기한 내 제출',
        certainty: 'confirmed',
        reason: null,
      },
      {
        action_id: analysis.action_flow[2].id,
        section: 'documents_required',
        fact_id: analysis.documents_required[0].id,
        source_quote: '제출 서류 확인',
        certainty: 'uncertain',
        reason: 'The association is unclear.',
      },
    ];
    const { container } = render(
      <InstructionResult
        result={{
          analysis: normalizeAnalysis(analysis),
          debug: null,
          synthetic: false,
        }}
        debugEnabled={false}
      />,
    );
    const chips = [
      ...container.querySelectorAll<HTMLAnchorElement>('.action-context a'),
    ];
    expect(chips).toHaveLength(2);
    for (const chip of chips) {
      const target = document.getElementById(chip.hash.slice(1));
      expect(target).not.toBeNull();
      expect(target!.closest('.instruction-result')).not.toBeNull();
      expect(chip.closest('.instruction-step')).not.toBeNull();
    }
    expect(chips[0]).toHaveAttribute('data-context-section', 'eligibility');
    expect(chips[1]).toHaveAttribute('data-context-section', 'deadlines');
    expect(
      container.querySelector(
        '.action-context [data-context-section="documents_required"]',
      ),
    ).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Details connected to actions' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('제출 서류 확인').length).toBeGreaterThan(0);
    expect(
      container.querySelectorAll('.action-context .step-arrow'),
    ).toHaveLength(0);
  });

  it('withholds uncertain relationships and replaces an exact repeated instruction with its canonical fact link', () => {
    const analysis = structuredClone(demos[0].analysis);
    const link = {
      action_id: analysis.action_flow[0].id,
      section: 'eligibility' as const,
      fact_id: analysis.eligibility[0].id,
      source_quote: '지원 대상',
      certainty: 'confirmed' as const,
      reason: null,
    };
    analysis.action_links = [link];
    analysis.eligibility[0].certainty = 'uncertain';
    analysis.eligibility[0].reason = 'Audience text is blurry.';
    const { container, rerender } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(container.querySelector('.action-context')).toBeNull();
    analysis.eligibility[0].certainty = 'confirmed';
    analysis.eligibility[0].reason = null;
    analysis.action_flow[0].certainty = 'uncertain';
    rerender(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(container.querySelector('.action-context')).toBeNull();
    analysis.action_flow[0].certainty = 'confirmed';
    analysis.action_flow[0].instruction = analysis.eligibility[0].text;
    rerender(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(container.querySelector('.action-context')).not.toBeNull();
    expect(
      container.querySelector(
        `[data-action-id="${analysis.action_flow[0].id}"] > p`,
      ),
    ).toBeNull();
    analysis.action_flow[0].instruction = `${analysis.eligibility[0].text}; check enrollment status first.`;
    rerender(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(container.querySelector('.action-context')).not.toBeNull();
    analysis.action_links = [];
    rerender(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(container.querySelector('.action-context')).toBeNull();
  });

  it('bundles generic document links without losing references, qualifiers or their individual source evidence', () => {
    const analysis = structuredClone(demos[0].analysis);
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    const links = container.querySelectorAll<HTMLAnchorElement>(
      '.action-context a[data-context-section="documents_required"]',
    );
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute(
      'data-context-ids',
      analysis.documents_required.map((item) => item.id).join(','),
    );
    for (const item of analysis.documents_required) {
      expect(links[0].getAttribute('aria-label')).toContain(item.text);
      expect(
        screen.getByRole('checkbox', { name: item.text }),
      ).toBeInTheDocument();
    }
    expect(document.getElementById(links[0].hash.slice(1))).not.toBeNull();
    expect(
      container.querySelectorAll('.transparency-details blockquote').length,
    ).toBeGreaterThan(analysis.documents_required.length);
  });
});

describe('importance navigation and evidence boundaries', () => {
  it('keeps action and fact anchors distinct when their source IDs are identical', () => {
    const analysis = structuredClone(demos[0].analysis);
    const oldId = analysis.action_flow[0].id;
    const sharedId = analysis.eligibility[0].id;
    analysis.action_flow[0].id = sharedId;
    analysis.action_links = analysis.action_links.map((link) => ({
      ...link,
      action_id: link.action_id === oldId ? sharedId : link.action_id,
    }));
    analysis.priority_signals = analysis.priority_signals.map((signal) => ({
      ...signal,
      action_ids: signal.action_ids.map((id) => (id === oldId ? sharedId : id)),
    }));
    analysis.action_links.push({
      action_id: sharedId,
      fact_id: sharedId,
      section: 'eligibility',
      source_quote: analysis.eligibility[0].source_quote,
      certainty: 'confirmed',
      reason: null,
    });
    const uniqueLinks = new Map(
      analysis.action_links.map((link) => [
        `${link.action_id}:${link.fact_id}`,
        link,
      ]),
    );
    analysis.action_links = [...uniqueLinks.values()];
    const { container } = render(
      <InstructionResult
        result={{
          analysis: normalizeAnalysis(analysis),
          synthetic: false,
          debug: null,
        }}
        debugEnabled={false}
      />,
    );
    const ids = [...container.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    const link = container.querySelector<HTMLAnchorElement>(
      `.action-context a[data-context-id="${sharedId}"]`,
    )!;
    const target = document.getElementById(link.hash.slice(1))!;
    expect(target).toHaveClass('fact-tile');
    expect(target).toHaveTextContent(analysis.eligibility[0].text);
    expect(
      container.querySelector(`[data-action-id="${sharedId}"]`)!.id,
    ).not.toBe(target.id);
  });

  it('places independent activities in their own priority while preserving each whole process', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.action_flow = analysis.action_flow
      .slice(0, 2)
      .map((action, index) => ({
        ...action,
        group_id: index === 0 ? 'optional-process' : 'critical-process',
        importance: index === 0 ? 'normal' : 'critical',
      }));
    analysis.action_groups = [
      {
        id: 'optional-process',
        title: 'Optional programme',
        relationship: 'independent',
      },
      {
        id: 'critical-process',
        title: 'Required deadline action',
        relationship: 'sequence',
      },
    ];
    analysis.action_links = [];
    analysis.priority_signals = [];
    render(
      <InstructionResult
        result={{ analysis, synthetic: false, debug: null }}
        debugEnabled={false}
      />,
    );
    expandNoticeDetails();
    const optional = screen.getByRole('region', { name: 'Optional programme' });
    const required = screen.getByRole('region', {
      name: 'Required deadline action',
    });
    expect(optional).not.toBe(required);
    expect(optional.closest('.notice-details')).toBe(
      required.closest('.notice-details'),
    );
    expect(optional.querySelector('.step-arrow')).toBeNull();
    expect(required.querySelector('.step-arrow')).toBeNull();
    expect(
      screen.getByRole('region', {
        name: 'Potentially important classifications',
      }),
    ).toHaveTextContent(analysis.action_flow[0].title);
    expect(
      screen.getByRole('region', { name: 'Important classifications' }),
    ).toHaveTextContent(analysis.action_flow[1].title);
  });

  it('exposes each item explanation on demand without folding the notice facts', () => {
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[2].analysis, synthetic: true, debug: null }}
        debugEnabled={false}
      />,
    );
    const explanation = container.querySelector<HTMLDetailsElement>(
      'details.classification-details',
    )!;
    const reason = explanation.querySelector('p')!;
    expect(reason).not.toBeVisible();
    fireEvent.click(explanation.querySelector('summary')!);
    expect(reason).toBeVisible();
    expect(reason.textContent!.length).toBeGreaterThan(20);
    expect(
      document.querySelector('.notice-detail-sections') as HTMLElement,
    ).toHaveTextContent('Student Hall, Room 201');
  });

  it('keeps importance evidence inspectable with its original source quotation', () => {
    const analysis = structuredClone(demos[2].analysis);
    render(<ExtractedInformation analysis={analysis} />);
    fireEvent.click(screen.getByText('View extracted information'));
    expect(
      screen.getByRole('heading', { name: 'Evidence used for importance' }),
    ).toBeVisible();
    expect(
      screen.getAllByText(analysis.priority_signals[0].source_quote, {
        selector: 'blockquote',
      }).length,
    ).toBeGreaterThan(0);
  });

  it('gives the uncertainty link a visible review target when only the overall reading is limited', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.quality = { assessment: 'limited', issues: [] };
    analysis.uncertainties = [];
    render(
      <InstructionResult
        result={{ analysis, synthetic: false, debug: null }}
        debugEnabled={false}
      />,
    );
    const summary = document.querySelector('.compact-uncertainty summary')!;
    expect(summary).toBeVisible();
    fireEvent.click(summary);
    expect(
      screen.getByRole('complementary', { name: 'Uncertainties' }),
    ).toHaveTextContent('Some readings or their importance need review.');
  });
});
