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
import { demos } from '../shared/fixtures';
import { normalizeAnalysis, type AnalysisResult } from '../shared/schema';
import {
  ContactCard,
  DocumentChecklist,
  ExtractedInformation,
  InstructionFlow,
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
      screen.getByText('Student Hall, Room 201', { selector: 'li' }),
    ).toBeInTheDocument();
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
      within(
        screen.getByRole('region', { name: 'Supporting information' }),
      ).queryByRole('heading', { name: 'Deadlines & dates' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('October · day unreadable')).toBeInTheDocument();
    expect(screen.getByText('Needs review')).toBeInTheDocument();
  });

  it('shows confirmed actions without implying a complete ordered sequence across an uncertain step', () => {
    const analysis = structuredClone(demos[0].analysis);
    analysis.action_flow[1].certainty = 'uncertain';
    analysis.action_flow[1].reason = 'Team requirements are unreadable.';
    const { container } = render(
      <InstructionFlow actions={analysis.action_flow} />,
    );
    expect(
      screen.getByRole('heading', {
        name: 'Confirmed actions — sequence needs review',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Form a team' }),
    ).not.toBeInTheDocument();
    expect(container.querySelectorAll('.step-arrow')).toHaveLength(0);
    expect(
      [...container.querySelectorAll('.step-number')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['01', '02', '03']);
  });

  it('handles an entirely uncertain action flow and empty instructions', () => {
    const actions = structuredClone(demos[2].analysis.action_flow).map(
      (item) => ({ ...item, certainty: 'uncertain' as const }),
    );
    const { rerender } = render(<InstructionFlow actions={actions} />);
    expect(
      screen.getByText(/No actions could be confirmed/),
    ).toBeInTheDocument();
    rerender(<InstructionFlow actions={[]} />);
    expect(screen.getByText(/no explicit action steps/)).toBeInTheDocument();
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
    expect(screen.getByText('Needs review')).toBeInTheDocument();
    expect(
      screen.getByRole('complementary', { name: 'Uncertainties' }),
    ).toHaveTextContent('Enrollment condition is not clear.');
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
