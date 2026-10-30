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

afterEach(cleanup);

describe('source-backed visual instructions', () => {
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
      screen.getByRole('region', { name: 'Potentially important' }),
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
    expect(
      screen.getByRole('complementary', { name: 'Uncertainties' }),
    ).toHaveTextContent('The deadline day is covered by glare');
    expect(
      within(screen.getByRole('region', { name: 'Important' })).queryByRole(
        'heading',
        { name: 'Deadlines & dates' },
      ),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('October · day unreadable')).toHaveLength(2);
    expect(
      within(screen.getByRole('region', { name: 'Potentially important' }))
        .getByRole('heading', { name: 'Locations' })
        .closest('section'),
    ).toHaveTextContent('Student Affairs Office');
    expect(
      within(screen.getByRole('region', { name: 'Important' })).queryByText(
        'October · day unreadable',
      ),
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

describe('importance classification and complete supporting information', () => {
  it('replaces question sections with three labeled importance levels and a source-based explanation', () => {
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[2].analysis, debug: null, synthetic: true }}
        debugEnabled={false}
      />,
    );
    expect(
      [...container.querySelectorAll('[data-priority]')].map((node) =>
        node.getAttribute('data-priority'),
      ),
    ).toEqual(['important', 'potential', 'skippable']);
    for (const label of [
      'Important',
      'Potentially important',
      'Can be skipped',
    ]) {
      const section = screen.getByRole('region', { name: label });
      expect(
        within(section).getByRole('heading', { name: label }),
      ).toBeInTheDocument();
      expect(
        section.querySelector('.priority-section-heading svg'),
      ).not.toBeNull();
    }
    expect(container.querySelector('[data-question]')).toBeNull();
    expect(
      screen.getByRole('heading', {
        name: demos[2].analysis.document.title_english,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Potentially important' }),
    ).toHaveTextContent('Student Hall, Room 201');
    const explanation = screen.getByRole('note', { name: 'Notice importance' });
    expect(explanation).toHaveTextContent(
      'Your eligibility has not been checked.',
    );
    expect(explanation.querySelector('p')).toHaveTextContent(
      /stated requirement|consequential change|critical date/,
    );
  });

  it('keeps all three empty levels without inventing facts or declaring an empty notice safe to skip', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.summary = '';
    analysis.deadlines = [];
    analysis.eligibility = [];
    analysis.locations = [];
    analysis.action_flow = [];
    analysis.action_groups = [];
    analysis.action_links = [];
    analysis.requirements = [];
    analysis.documents_required = [];
    analysis.benefits = [];
    analysis.warnings = [];
    analysis.additional_information = [];
    analysis.extracted_information = [];
    analysis.priority_signals = [];
    analysis.uncertainties = [];
    analysis.contact = {
      method: null,
      department: null,
      email: null,
      phone: null,
      website: null,
    };
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(container.querySelectorAll('[data-priority]')).toHaveLength(3);
    expect(
      screen.getAllByText('No information classified at this level.'),
    ).toHaveLength(2);
    expect(
      screen.getByText('Nothing confidently identified as skippable.'),
    ).toBeVisible();
    expect(screen.getByRole('note', { name: 'Notice importance' })).toHaveClass(
      'importance-potential',
    );
    expect(container.querySelector('.instruction-step')).toBeNull();
    expect(container.querySelector('.contact-card')).toBeNull();
  });

  it('preserves a questions-only channel and source image without inventing an application method or URL', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.action_flow = [];
    analysis.action_groups = [];
    analysis.action_links = [];
    analysis.priority_signals = [];
    analysis.requirements = [];
    analysis.documents_required = [];
    analysis.contact = {
      department: null,
      phone: null,
      email: null,
      website: null,
      method: fact(
        'Use the recruitment-site Q&A board for questions.',
        '문의방법: 채용 사이트 문의 게시판',
      ),
    };
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
        originalUrl="/original-notice.png"
      />,
    );
    const potential = screen.getByRole('region', {
      name: 'Potentially important',
    });
    expect(within(potential).getByText('Questions / support')).toBeVisible();
    expect(
      within(potential).getByText(
        'Use the recruitment-site Q&A board for questions.',
      ),
    ).toBeVisible();
    expect(within(potential).queryByRole('link')).toBeNull();
    expect(container.querySelector('.instruction-step')).toBeNull();
    fireEvent.click(
      within(potential).getByRole('button', {
        name: 'Check source: Questions / support',
      }),
    );
    expect(
      within(screen.getByRole('dialog')).getByText(
        '문의방법: 채용 사이트 문의 게시판',
      ),
    ).toBeVisible();
    expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute(
      'src',
      '/original-notice.png',
    );
  });

  it('links source-supported questions to their stable contact fact across importance levels', () => {
    const analysis = structuredClone(demos[2].analysis);
    const method = fact(
      'Questions: use the recruitment-site Q&A board.',
      '문의방법: 채용 사이트 문의 게시판',
    );
    analysis.contact.method = method;
    analysis.action_links = [
      {
        action_id: analysis.action_flow[0].id,
        fact_id: method.id,
        section: 'contact',
        source_quote: '문의방법: 채용 사이트 문의 게시판',
        certainty: 'confirmed',
        reason: null,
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
    const link = container.querySelector<HTMLAnchorElement>(
      '.action-context a[data-context-section="contact"]',
    )!;
    expect(link).not.toBeNull();
    const target = document.getElementById(link.hash.slice(1))!;
    expect(target).toHaveTextContent(method.text);
    expect(target.closest('[data-priority]')).toHaveAttribute(
      'data-priority',
      'potential',
    );
  });

  it('preserves confirmed contacts and safe links without duplicating them between importance levels', () => {
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[2].analysis, debug: null, synthetic: true }}
        debugEnabled={false}
      />,
    );
    const potential = screen.getByRole('region', {
      name: 'Potentially important',
    });
    expect(
      within(potential).getByRole('heading', { name: 'Contact' }),
    ).toBeInTheDocument();
    expect(
      within(potential).getByText('International Office'),
    ).toBeInTheDocument();
    expect(
      within(potential).getByRole('link', {
        name: 'international@example.edu',
      }),
    ).toHaveAttribute('href', 'mailto:international@example.edu');
    expect(
      within(potential).getByRole('link', {
        name: 'https://example.edu/welcome',
      }),
    ).toHaveAttribute('href', 'https://example.edu/welcome');
    expect(container.querySelectorAll('.contact-list')).toHaveLength(1);
  });

  it('keeps unreadable contacts visible for review without actionable email links or green labels', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.contact.email!.certainty = 'uncertain';
    analysis.contact.email!.reason =
      'The email address is partly covered by glare.';
    render(
      <InstructionResult
        result={{
          analysis: normalizeAnalysis(analysis),
          debug: null,
          synthetic: false,
        }}
        debugEnabled={false}
      />,
    );
    const potential = screen.getByRole('region', {
      name: 'Potentially important',
    });
    const review = within(potential).getByRole('complementary', {
      name: 'Details to check',
    });
    expect(review).toHaveTextContent('international@example.edu');
    expect(review).toHaveTextContent(
      'The email address is partly covered by glare.',
    );
    expect(within(review).getByText('Unconfirmed')).toBeInTheDocument();
    expect(
      within(potential).queryByRole('link', {
        name: 'international@example.edu',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Can be skipped' }),
    ).not.toHaveTextContent('international@example.edu');
    expect(
      screen.getByRole('note', { name: 'Notice importance' }),
    ).toHaveTextContent('Needs check');
  });

  it('withholds uncertain venues from confident cards and links to the full review after the levels', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.locations[0].certainty = 'uncertain';
    analysis.locations[0].reason = 'The room number is covered by glare.';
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
    const potential = screen.getByRole('region', {
      name: 'Potentially important',
    });
    expect(potential.querySelector('.location-card')).toBeNull();
    expect(
      within(potential).getByRole('complementary', {
        name: 'Details to check',
      }),
    ).toHaveTextContent('The room number is covered by glare.');
    expect(
      screen.getByRole('region', { name: 'Can be skipped' }),
    ).not.toHaveTextContent('Student Hall, Room 201');
    const fullReview = screen.getByRole('complementary', {
      name: 'Uncertainties',
    });
    expect(
      screen.getByRole('link', {
        name: 'Some details need checking. View uncertainties.',
      }),
    ).toHaveAttribute('href', '#' + fullReview.id);
    expect(
      Boolean(
        screen
          .getByRole('region', { name: 'Can be skipped' })
          .compareDocumentPosition(fullReview) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      container.querySelector('.notice-classification .uncertainty-notice'),
    ).toBeNull();
    expect(screen.getAllByText('장소: 학생회관 201호').length).toBeGreaterThan(
      0,
    );
  });

  it('preserves historical location-like text without inventing venue associations or an action sequence', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.locations = [];
    analysis.action_groups = [];
    analysis.priority_signals = [];
    analysis.action_flow = analysis.action_flow.map((action) => ({
      ...action,
      group_id: null,
    }));
    analysis.additional_information = [
      fact('Student Hall, Room 201', '장소: 학생회관 201호'),
    ];
    const { container } = render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    expect(container.querySelector('.location-card')).toBeNull();
    expect(
      screen.getByRole('region', { name: 'Potentially important' }),
    ).toHaveTextContent('Student Hall, Room 201');
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    expect(container.querySelectorAll('.step-number')).toHaveLength(0);
    expect(screen.getAllByText('Order unconfirmed.').length).toBeGreaterThan(0);
  });

  it('labels only supported nonessential background as skippable and explains that decision', () => {
    const analysis = structuredClone(demos[2].analysis);
    const background = fact(
      'This is the third annual welcome session.',
      '제3회 환영 행사',
    );
    const uncertain = {
      ...fact('An unreadable note.', '일부 가림'),
      certainty: 'uncertain' as const,
      reason: 'The rest of this note is covered.',
    };
    analysis.additional_information = [background, uncertain];
    analysis.priority_signals = [
      {
        kind: 'background',
        fact_ids: [background.id],
        action_ids: [],
        source_quote: '제3회 환영 행사',
        certainty: 'confirmed',
        reason: null,
      },
    ];
    render(
      <InstructionResult
        result={{
          analysis: normalizeAnalysis(analysis),
          debug: null,
          synthetic: false,
        }}
        debugEnabled={false}
      />,
    );
    const skippable = screen.getByRole('region', { name: 'Can be skipped' });
    expect(skippable).toHaveTextContent(background.text);
    expect(skippable).toHaveTextContent(
      'The source presents this as nonessential background. It can be skipped when deciding what action to take.',
    );
    expect(skippable).not.toHaveTextContent(uncertain.text);
    expect(
      screen.getByRole('region', { name: 'Potentially important' }),
    ).toHaveTextContent(uncertain.text);
    expect(
      screen.getByRole('note', { name: 'Notice importance' }),
    ).toHaveTextContent('Needs check');
  });

  it('gives dates marked critical priority while keeping the order within each priority', () => {
    const normal = demos[2].analysis.deadlines[1];
    const critical = demos[2].analysis.deadlines[0];
    const { container } = render(
      <DeadlineCard
        items={[
          { ...normal, label: 'First event' },
          { ...critical, label: 'First application deadline' },
          { ...normal, label: 'Second event' },
          { ...critical, label: 'Second application deadline' },
        ]}
      />,
    );
    expect(
      [...container.querySelectorAll('.deadline-item > span:first-child')].map(
        (node) => node.textContent,
      ),
    ).toEqual([
      'First application deadline',
      'Second application deadline',
      'First event',
      'Second event',
    ]);
    expect(screen.getAllByText('Important')).toHaveLength(2);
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
    expect(screen.getByRole('table')).toHaveTextContent(
      'TOEICAt least 700 points',
    );
    expect(screen.getByText('Any one')).toBeVisible();
    expect(
      within(
        screen.getByRole('region', { name: 'Potentially important' }),
      ).getByText(analysis.eligibility[0].text),
    ).toBeVisible();
    expect(
      screen
        .getByRole('region', { name: 'Potentially important' })
        .querySelector('.benefit-card .fact-text'),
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
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Important' })).getByRole(
        'button',
        {
          name: `Check source: ${analysis.deadlines[0].label}`,
        },
      ),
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

  it('provides working navigation to each importance level instead of question shortcuts', () => {
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[0].analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    const shortcuts = within(
      screen.getByRole('navigation', { name: 'Importance levels' }),
    ).getAllByRole('link');
    expect(shortcuts.map((link) => link.textContent)).toEqual([
      'Important',
      'Potentially important',
      'Can be skipped',
    ]);
    for (const link of shortcuts)
      expect(
        document.getElementById((link as HTMLAnchorElement).hash.slice(1)),
      ).not.toBeNull();
    expect(container.querySelector('.notice-overview')).toBeNull();
    expect(container.querySelector('[data-question]')).toBeNull();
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
    const extra = screen.getByRole('region', { name: 'Potentially important' });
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
      expect(target!.closest('[data-priority]')).not.toBeNull();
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
    expect(
      screen
        .getByRole('region', { name: 'Optional programme' })
        .closest('[data-priority]'),
    ).toHaveAttribute('data-priority', 'potential');
    expect(
      screen
        .getByRole('region', { name: 'Required deadline action' })
        .closest('[data-priority]'),
    ).toHaveAttribute('data-priority', 'important');
  });

  it('exposes each item explanation on demand without folding the notice facts', () => {
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[2].analysis, synthetic: true, debug: null }}
        debugEnabled={false}
      />,
    );
    const explanation = container.querySelector<HTMLDetailsElement>(
      'details.classification-reason',
    )!;
    const reason = explanation.querySelector('p')!;
    expect(reason).not.toBeVisible();
    fireEvent.click(explanation.querySelector('summary')!);
    expect(reason).toBeVisible();
    expect(reason.textContent!.length).toBeGreaterThan(20);
    expect(
      screen.getByRole('region', { name: 'Potentially important' }),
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
    const link = screen.getByRole('link', {
      name: 'Some details need checking. View uncertainties.',
    });
    const review = screen.getByRole('complementary', { name: 'Uncertainties' });
    expect(link).toHaveAttribute('href', `#${review.id}`);
    expect(review).toBeVisible();
  });
});
