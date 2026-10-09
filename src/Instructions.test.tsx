// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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
    expect(screen.getByRole('region', { name: 'Where' })).toHaveTextContent(
      'Student Hall, Room 201',
    );
    expect(screen.getByText('유학생 환영 행사 참가 신청')).toBeInTheDocument();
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
      within(screen.getByRole('region', { name: 'When' })).queryByRole(
        'heading',
        { name: 'Deadlines & dates' },
      ),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('October · day unreadable')).toHaveLength(2);
    expect(
      within(screen.getByRole('region', { name: 'Where' })).getByText(
        'Student Affairs Office',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'When' })).getByText(
        'No details found',
      ),
    ).toBeInTheDocument();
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
    expect(screen.getByText('No details found')).toBeInTheDocument();
    rerender(<InstructionFlow actions={[]} />);
    expect(screen.getByText('No details found')).toBeInTheDocument();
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

describe('consistent question template', () => {
  it('places confirmed contact details in How alongside the application instructions', () => {
    render(
      <InstructionResult
        result={{ analysis: demos[2].analysis, debug: null, synthetic: true }}
        debugEnabled={false}
      />,
    );
    const how = screen.getByRole('region', { name: 'How' });
    expect(
      within(how).getByRole('heading', { name: 'Contact' }),
    ).toBeInTheDocument();
    expect(within(how).getByText('International Office')).toBeInTheDocument();
    expect(
      within(how).getByRole('link', { name: 'international@example.edu' }),
    ).toHaveAttribute('href', 'mailto:international@example.edu');
    expect(
      within(how).getByRole('link', { name: 'https://example.edu/welcome' }),
    ).toHaveAttribute('href', 'https://example.edu/welcome');
    expect(
      within(screen.getByRole('region', { name: 'Extra' })).queryByRole(
        'heading',
        { name: 'Contact' },
      ),
    ).not.toBeInTheDocument();
  });

  it('keeps unreadable contact details beside How without making them actionable links', () => {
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
    const how = screen.getByRole('region', { name: 'How' });
    const review = within(how).getByRole('complementary', {
      name: 'Contacts to check',
    });
    expect(review).toHaveTextContent('international@example.edu');
    expect(review).toHaveTextContent(
      'The email address is partly covered by glare.',
    );
    expect(within(review).getByText('Unconfirmed')).toBeInTheDocument();
    expect(
      within(how).queryByRole('link', { name: 'international@example.edu' }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Extra' })).queryByRole(
        'complementary',
        { name: 'Contacts to check' },
      ),
    ).not.toBeInTheDocument();
  });

  it('shows contacts in How without creating Extra or treating a contact as an application procedure', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.action_flow = [];
    analysis.action_groups = [];
    analysis.benefits = [];
    analysis.warnings = [];
    analysis.additional_information = [];
    render(
      <InstructionResult
        result={{ analysis, debug: null, synthetic: false }}
        debugEnabled={false}
      />,
    );
    const how = screen.getByRole('region', { name: 'How' });
    expect(
      within(how).getByRole('heading', { name: 'Contact' }),
    ).toBeInTheDocument();
    expect(within(how).getByText('No instructions found')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Extra' }),
    ).not.toBeInTheDocument();
  });

  it('keeps What, When, Who, Where, How, and conditional Extra in the actual reading order', () => {
    const { container } = render(
      <InstructionResult
        result={{ analysis: demos[2].analysis, debug: null, synthetic: true }}
        debugEnabled={false}
      />,
    );
    expect(
      [...container.querySelectorAll('[data-question]')].map((node) =>
        node.getAttribute('data-question'),
      ),
    ).toEqual(['what', 'when', 'who', 'where', 'how', 'extra']);
    for (const question of ['What', 'When', 'Who', 'Where', 'How', 'Extra'])
      expect(
        screen.getByRole('region', { name: question }),
      ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'What' })).getByRole(
        'heading',
        { name: demos[2].analysis.document.title_english },
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'When' })).getByText(
        'October 12, 2026 · 14:00',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Who' })).getByText(
        'International students',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Where' })).toHaveTextContent(
      'Student Hall, Room 201',
    );
  });

  it('preserves five questions with neutral missing-answer placeholders and omits empty Extra', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.summary = '';
    analysis.deadlines = [];
    analysis.eligibility = [];
    analysis.locations = [];
    analysis.action_flow = [];
    analysis.action_groups = [];
    analysis.requirements = [];
    analysis.documents_required = [];
    analysis.benefits = [];
    analysis.warnings = [];
    analysis.additional_information = [];
    analysis.contact = {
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
    expect(
      [...container.querySelectorAll('[data-question]')].map((node) =>
        node.getAttribute('data-question'),
      ),
    ).toEqual(['what', 'when', 'who', 'where', 'how']);
    expect(screen.getAllByText('No details found')).toHaveLength(5);
    expect(
      screen.queryByRole('region', { name: 'Extra' }),
    ).not.toBeInTheDocument();
  });

  it('keeps uncertain locations in review areas and places the detailed global review after the template', () => {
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
    const where = screen.getByRole('region', { name: 'Where' });
    expect(where.querySelector('.location-card')).toBeNull();
    expect(within(where).getByText('No details found')).toBeInTheDocument();
    expect(
      within(where).getByRole('complementary', { name: 'Locations to check' }),
    ).toHaveTextContent('The room number is covered by glare.');
    expect(within(where).getByText('Unconfirmed')).toBeInTheDocument();
    const fullReview = screen.getByRole('complementary', {
      name: 'Uncertainties',
    });
    const compactLink = within(
      screen.getByRole('region', { name: 'What' }),
    ).getByRole('link', { name: /detail needs review/ });
    expect(compactLink).toHaveAttribute('href', `#${fullReview.id}`);
    expect(
      Boolean(
        screen
          .getByRole('region', { name: 'How' })
          .compareDocumentPosition(fullReview) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      container.querySelector('[data-question="what"] .uncertainty-notice'),
    ).toBeNull();
    expect(screen.getAllByText('장소: 학생회관 201호').length).toBeGreaterThan(
      0,
    );
  });

  it('preserves legacy location-like additional information in Extra without inventing a Where answer', () => {
    const analysis = structuredClone(demos[2].analysis);
    analysis.locations = [];
    analysis.action_groups = [];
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
    expect(
      within(screen.getByRole('region', { name: 'Where' })).getByText(
        'No details found',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Extra' })).toHaveTextContent(
      'Student Hall, Room 201',
    );
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    expect(container.querySelectorAll('.step-number')).toHaveLength(0);
    expect(screen.getByText('Order unconfirmed.')).toBeInTheDocument();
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

  it('uses distinct group hues beyond four activities while retaining titles and boundaries', () => {
    const groups = Array.from({ length: 5 }, (_, index) => ({
      id: `activity-${index}`,
      title: `Activity ${index + 1}`,
      relationship: 'independent' as const,
    }));
    const actions = groups.map((group, index) => ({
      ...demos[0].analysis.action_flow[0],
      step: index + 1,
      group_id: group.id,
    }));
    const { container } = render(
      <InstructionFlow actions={actions} groups={groups} />,
    );
    const nodes = [...container.querySelectorAll<HTMLElement>('.action-group')];
    expect(
      new Set(nodes.map((node) => node.style.getPropertyValue('--group-hue')))
        .size,
    ).toBe(5);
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
    expect(container.querySelector('.instruction-step > p')).toBeNull();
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
    expect(container.querySelector('.extracted-fact')).toHaveTextContent(
      'submit THE form.',
    );
  });

  it('shows exact date endpoints and the complete time and early-ending conditions alongside the calendar', () => {
    const item = {
      ...demos[2].analysis.deadlines[0],
      start: '2026-09-14',
      end: '2026-11-30',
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
            start: null,
            end: null,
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
        items={[{ ...item, start: '2026-09-14', end: '2026-09-14' }]}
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
    const extra = screen.getByRole('region', { name: 'Extra' });
    expect(extra).toHaveTextContent(analysis.benefits[0].text);
    expect(extra).toHaveTextContent(analysis.benefits[1].text);
    expect(
      [...extra.querySelectorAll('mark[data-numeric-value]')].map(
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
        step: analysis.action_flow[0].step,
        section: 'eligibility',
        index: 0,
        source_quote: '지원 대상 확인',
        certainty: 'confirmed',
        reason: null,
      },
      {
        step: analysis.action_flow[3].step,
        section: 'deadlines',
        index: 0,
        source_quote: '기한 내 제출',
        certainty: 'confirmed',
        reason: null,
      },
      {
        step: analysis.action_flow[2].step,
        section: 'documents_required',
        index: 0,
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
      expect(target!.closest('[data-question]')).not.toBeNull();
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

  it('draws no relationship for uncertain actions, uncertain targets, legacy empty links, or an exact repeated fact', () => {
    const analysis = structuredClone(demos[0].analysis);
    const link = {
      step: analysis.action_flow[0].step,
      section: 'eligibility' as const,
      index: 0,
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
    expect(container.querySelector('.action-context')).toBeNull();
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
    expect(links[0]).toHaveAttribute('data-context-indices', '0,1,2');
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
