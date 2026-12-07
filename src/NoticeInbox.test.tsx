// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
  act,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoticeInbox } from './components/NoticeInbox';
import { analyzeImage, detectPosters, readOverview, RequestError } from './api';
import { posterFixture } from '../tests/posterFixture';
import { blankProfile } from '../shared/profile';
import { demos } from '../shared/fixtures';
import { overviewFixture } from '../tests/overviewFixture';
import { installBrowserFileAPIs } from '../tests/browserFiles';
import type { OverviewResult } from '../shared/overview';

vi.mock('./imageUpload', async (original) => ({
  ...(await original<typeof import('./imageUpload')>()),
  createImagePreview: vi.fn(async (file: File) => file),
  createSourcePreview: vi.fn(async (file: File) => ({ blob: file })),
  prepareOverviewUpload: vi.fn(async (file: File) => file),
  cropPoster: vi.fn(
    async (file: File, _bounds: unknown, index: number) =>
      new File([file], `${file.name}-poster-${index + 1}.jpg`, {
        type: 'image/jpeg',
      }),
  ),
}));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  detectPosters: vi.fn(),
  readOverview: vi.fn(),
  analyzeImage: vi.fn(),
  compareImage: vi.fn(),
}));
const props = () => ({
  config: {
    live_available: true,
    debug_enabled: false,
    comparison_enabled: false,
    models: [],
    max_image_bytes: 25 * 1024 * 1024,
  },
  offline: false,
  profile: blankProfile(),
  feedbackEntries: [],
  active: true,
  onOpen: vi.fn(),
  onComparison: vi.fn(),
  onEditProfile: vi.fn(),
});
const file = (name: string) => new File([name], name, { type: 'image/png' });
async function add(names: string[]) {
  fireEvent.change(screen.getByLabelText('Upload notice image'), {
    target: { files: names.map(file) },
  });
  await waitFor(() =>
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(
      names.length,
    ),
  );
}
async function expandBundle(count: number) {
  const summary = screen.getByText(`${count} similar posters`, { exact: true });
  fireEvent.click(summary);
  const group = summary.closest('details')!;
  await waitFor(() =>
    expect(within(group).getAllByRole('article')).toHaveLength(count),
  );
  return group;
}
beforeEach(() => {
  installBrowserFileAPIs();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:notice');
      static revokeObjectURL = vi.fn();
    },
  );
  vi.mocked(detectPosters).mockImplementation(async () => posterFixture());
  vi.mocked(readOverview).mockImplementation(async (source) => ({
    overview: overviewFixture(
      source.name.startsWith('event')
        ? 'event'
        : source.name.startsWith('scholarship')
          ? 'scholarship'
          : 'research',
    ),
    timing_ms: 100,
  }));
  vi.mocked(analyzeImage).mockResolvedValue({
    analysis: demos[0].analysis,
    debug: null,
    synthetic: false,
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('multiple-notice inbox', () => {
  it('bundles duplicate important notices while retaining every source and independent full reading', async () => {
    const p = props();
    p.profile.categories.research = 'priority';
    render(<NoticeInbox {...p} />);
    await add(['first.png', 'second.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read 2 notices' }));
    await screen.findByText('2 of 2 overviews ready');
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(
      within(screen.getByRole('article')).getAllByText('Important', {
        exact: true,
      }),
    ).toHaveLength(1);
    const group = await expandBundle(2);
    expect(analyzeImage).not.toHaveBeenCalled();
    const sources = within(group).getAllByRole('article');
    fireEvent.click(
      within(sources[0]).getByRole('button', { name: 'View details' }),
    );
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledOnce());
    fireEvent.click(
      within(sources[1]).getByRole('button', { name: 'View details' }),
    );
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledTimes(2));
    expect(p.onOpen.mock.calls[0][0].id).not.toBe(p.onOpen.mock.calls[1][0].id);
    expect(readOverview).toHaveBeenCalledTimes(2);
  });
  it('marks differing dates in a related group without combining either reading', async () => {
    vi.mocked(readOverview).mockImplementation(async (source) => {
      const overview = overviewFixture();
      if (source.name.startsWith('updated')) {
        overview.points[1] = {
          section: 'deadlines',
          text: 'Apply September 1–21',
          source_quote: '신청 9월 1일~21일',
        };
      }
      return { overview, timing_ms: 1 };
    });
    render(<NoticeInbox {...props()} />);
    await add(['original.png', 'updated.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read 2 notices' }));
    await screen.findByText('2 of 2 overviews ready');
    expect(screen.getByText('Readings differ · compare')).toBeVisible();
    const group = await expandBundle(2);
    const cards = within(group).getAllByRole('article');
    for (const card of cards)
      fireEvent.click(within(card).getByText('Source & checks'));
    expect(within(cards[0]).getByText('신청 9월 1일~20일')).toBeVisible();
    expect(within(cards[1]).getByText('신청 9월 1일~21일')).toBeVisible();
    expect(analyzeImage).not.toHaveBeenCalled();
  });
  it('shows an inferred year in the date and marks a past event expired', async () => {
    vi.setSystemTime(new Date('2026-12-07T03:00:00Z'));
    const overview = overviewFixture();
    overview.audience = null;
    overview.points[1] = {
      section: 'deadlines',
      text: 'Seminar on November 28 at 3 PM',
      source_quote: '11월 28일 오후 3시',
    };
    overview.compact_facts = [{ kind: 'date', text: 'Nov 28', point: 1 }];
    vi.mocked(readOverview).mockResolvedValue({
      overview,
      timing_ms: 1,
      inferences: [
        {
          text: 'Likely seminar year: 2026',
          basis: 'Recent poster and printed weekday.',
          confidence: 0.99,
          date_year: { point: 1, year: 2026 },
        },
      ],
    });
    render(<NoticeInbox {...props()} />);
    await add(['seminar.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    const card = await screen.findByRole('article');
    expect(
      within(card).getByRole('button', { name: 'Nov 28, 2026 Expired' }),
    ).toBeVisible();
    expect(within(card).queryByText('Needs checking')).not.toBeInTheDocument();
    expect(within(card).queryByText(/year inferred/)).not.toBeInTheDocument();
    fireEvent.click(within(card).getByText('Source & checks'));
    expect(within(card).getByText('11월 28일 오후 3시')).toBeVisible();
    expect(
      within(card).getByText(/Inferred reading: Likely seminar year/),
    ).toBeVisible();
    expect(analyzeImage).not.toHaveBeenCalled();
  });
  it('shows one priority for related photos and opens merged details from the contributing source', async () => {
    const p = props();
    p.profile.categories.research = 'priority';
    p.profile.categories.events = 'avoid';
    vi.mocked(readOverview).mockImplementation(async (source) => {
      const overview = overviewFixture();
      overview.grouping_identity = {
        headline: '학생 연구팀 모집 안내',
        organizer: '학생연구지원실',
        edition: null,
        role: null,
        application_window: '신청 9월 1일~20일',
        event_schedule: null,
        location: null,
      };
      if (source.name.startsWith('second')) {
        overview.title = 'Undergraduate research team recruitment';
        overview.topics[0].category = 'events';
        overview.points.push({
          section: 'locations',
          text: 'Orientation at the student hall.',
          source_quote: '학생회관에서 오리엔테이션 진행',
        });
      }
      return { overview, timing_ms: 1 };
    });
    render(<NoticeInbox {...p} />);
    await add(['first.png', 'second.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read 2 notices' }));
    await screen.findByText('2 of 2 overviews ready');
    expect(
      screen.getAllByRole('button', {
        name: /^Show overview:.*\(Important\)$/,
      }),
    ).toHaveLength(2);
    const representative = screen.getByRole('article', {
      name: 'Student research recruitment',
    });
    const supplemental = within(representative).getByRole('list', {
      name: 'Details from related posters',
    });
    fireEvent.click(
      within(supplemental).getByRole('button', {
        name: 'Orientation at the student hall.',
      }),
    );
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledOnce());
    expect(p.onOpen.mock.calls[0][0]).toMatchObject({
      file: { name: 'second.png-poster-1.jpg' },
      target: 'locations',
    });
    expect(
      within(
        screen.getByRole('article', {
          name: 'Undergraduate research team recruitment',
        }),
      ).getByText('Important', { exact: true }),
    ).toBeVisible();
  });
  it('shows compact icon facts and opens source checks independently of full details', async () => {
    const overview = overviewFixture();
    overview.points[0].text =
      'A paid research placement is recruiting student assistants.';
    overview.points[1] = {
      section: 'deadlines',
      text: 'Apply by September 20 at 18:00',
      source_quote: '신청 9월 20일 18:00까지',
    };
    overview.points.push({
      section: 'locations',
      text: 'Visit the student hall',
      source_quote: '학생회관',
    });
    overview.compact_facts = [
      { kind: 'date', text: 'Apply by Sep 20', point: 1 },
      { kind: 'time', text: '18:00', point: 1 },
      { kind: 'location', text: 'Student hall', point: 4 },
    ];
    vi.mocked(readOverview).mockResolvedValue({ overview, timing_ms: 1 });
    const p = props();
    p.profile.categories.research = 'priority';
    render(<NoticeInbox {...p} />);
    await add(['research.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    const card = await screen.findByRole('article');
    expect(within(card).getByText('Important', { exact: true })).toBeVisible();
    expect(
      within(card).queryByText('Matches a current priority.'),
    ).not.toBeInTheDocument();
    expect(
      within(card).getByText(overview.points[0].text, { selector: 'p' }),
    ).toBeVisible();
    expect(screen.queryByText('Why this level?')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Next steps apply only if you choose to join.'),
    ).not.toBeInTheDocument();
    for (const name of ['Apply by Sep 20', '18:00', 'Student hall']) {
      const button = within(card).getByRole('button', { name });
      expect(button.querySelector('svg')).not.toBeNull();
    }
    expect(analyzeImage).not.toHaveBeenCalled();
    const source = within(card).getByRole('button', {
      name: 'Source & checks',
    });
    expect(source).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(source);
    expect(source).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(card).getByText('Eligibility: check the stated conditions.'),
    ).toBeVisible();
    expect(within(card).getByText('신청 9월 20일 18:00까지')).toBeVisible();
    expect(analyzeImage).not.toHaveBeenCalled();
    fireEvent.click(within(card).getByRole('button', { name: '18:00' }));
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledOnce());
    expect(p.onOpen.mock.calls[0][0].target).toBe('deadlines');
    fireEvent.click(within(card).getByRole('button', { name: 'Student hall' }));
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledTimes(2));
    expect(p.onOpen.mock.calls[1][0].target).toBe('locations');
    expect(analyzeImage).toHaveBeenCalledOnce();
  });
  it.each([
    {
      label: 'clears an earlier warning',
      retakeReason: null,
      expectedReason: null,
    },
    {
      label: 'retains legacy warnings without a later decision',
      retakeReason: undefined,
      expectedReason: 'A small overlap covers the right margin.',
    },
    {
      label: 'keeps a specific consequential missing field',
      retakeReason: 'The application deadline is obscured.',
      expectedReason: 'The application deadline is obscured.',
    },
  ])(
    'a readable overview $label without blocking its useful facts',
    async ({ retakeReason, expectedReason }) => {
      const scene = posterFixture();
      scene.scene.posters[0].confidence = 0.91;
      scene.scene.posters[0].retake_reason =
        'A small overlap covers the right margin.';
      vi.mocked(detectPosters).mockResolvedValue(scene);
      vi.mocked(readOverview).mockResolvedValue({
        overview: overviewFixture(),
        retake_reason: retakeReason,
        timing_ms: 1,
      });
      render(<NoticeInbox {...props()} />);
      await add(['overlap.png']);
      fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
      await screen.findByText('1 of 1 overviews ready');
      const card = screen.getByRole('article');
      expect(
        within(card).getByRole('button', { name: 'View details' }),
      ).toBeEnabled();
      expect(
        within(card).getByRole('button', { name: 'Apply September 1–20.' }),
      ).toBeEnabled();
      expect(screen.queryByText(/New photo needed/)).not.toBeInTheDocument();
      if (expectedReason) {
        expect(
          within(card).getByText(`A clearer photo may help: ${expectedReason}`),
        ).toBeVisible();
        expect(
          within(card).getByRole('button', { name: 'Retake poster' }),
        ).toBeEnabled();
      } else {
        expect(
          within(card).queryByRole('button', { name: 'Retake poster' }),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByText(/A small overlap covers/),
        ).not.toBeInTheDocument();
      }
    },
  );
  it('includes a retake-only card in the needs-checking filter', async () => {
    vi.mocked(readOverview).mockResolvedValue({
      overview: overviewFixture(),
      timing_ms: 1,
      retake_reason: 'The lower edge is clipped.',
    });
    const p = props();
    p.profile.categories.research = 'priority';
    render(<NoticeInbox {...p} />);
    await add(['research.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await screen.findByText('1 of 1 overviews ready');
    fireEvent.click(screen.getByText('Filters', { exact: true }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Show' }), {
      target: { value: 'check' },
    });
    expect(screen.getByRole('article')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retake poster' })).toBeVisible();
  });
  it('cancels requested details when their parent photo is removed and ignores a late result', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof analyzeImage>>) => void;
    vi.mocked(analyzeImage).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const p = props();
    render(<NoticeInbox {...p} />);
    await add(['board.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await screen.findByText('1 of 1 overviews ready');
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await waitFor(() => expect(analyzeImage).toHaveBeenCalledOnce());
    const signal = vi.mocked(analyzeImage).mock.calls[0][1];
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove board.png', hidden: true }),
    );
    expect(signal.aborted).toBe(true);
    await act(async () =>
      resolve({ analysis: demos[0].analysis, debug: null, synthetic: false }),
    );
    expect(p.onOpen).not.toHaveBeenCalled();
    expect(screen.queryByText('Your notices')).not.toBeInTheDocument();
  });
  it('replaces an unreadable whole photo while retaining results from another source', async () => {
    vi.mocked(detectPosters).mockImplementation(async (source) =>
      source.name === 'blur.png'
        ? {
            scene: {
              posters: [],
              photo_retake_reason: 'The whole photo is blurred.',
              more_posters: false,
            },
            timing_ms: 1,
          }
        : posterFixture(),
    );
    render(<NoticeInbox {...props()} />);
    await add(['blur.png', 'clear.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read 2 notices' }));
    await screen.findByText('1 of 1 overviews ready');
    fireEvent.click(
      screen.getByRole('button', { name: 'Upload replacement photo' }),
    );
    fireEvent.change(screen.getByLabelText('Upload replacement photo'), {
      target: { files: [file('new.png')] },
    });
    await screen.findByText('2 of 2 overviews ready');
    expect(detectPosters).toHaveBeenCalledTimes(3);
    expect(readOverview).toHaveBeenCalledTimes(2);
    await expandBundle(2);
  });
  it('limits original photos to three while allowing multiple independent posters per photo', async () => {
    const scene = posterFixture();
    scene.scene.posters.push({
      ...scene.scene.posters[0],
      label: 'Second poster',
      bounds: { left: 0.5, top: 0, right: 1, bottom: 1 },
      retake_reason: 'Small print is blurred.',
    });
    vi.mocked(detectPosters).mockResolvedValue(scene);
    const p = props();
    p.profile.categories.research = 'priority';
    render(<NoticeInbox {...p} />);
    fireEvent.change(screen.getByLabelText('Upload notice image'), {
      target: { files: ['a.png', 'b.png', 'c.png', 'd.png'].map(file) },
    });
    await screen.findByText(/Use up to 3 photos/);
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Read 3 notices' }));
    await screen.findByText('6 of 6 overviews ready');
    expect(detectPosters).toHaveBeenCalledTimes(3);
    expect(readOverview).toHaveBeenCalledTimes(6);
    const group = await expandBundle(6);
    expect(within(group).getAllByText(/A clearer photo may help/)).toHaveLength(
      3,
    );
  });
  it('replaces one unreadable poster without detecting again or discarding its readable neighbor', async () => {
    const scene = posterFixture();
    scene.scene.posters.push({
      ...scene.scene.posters[0],
      label: 'Blurry poster',
    });
    vi.mocked(detectPosters).mockResolvedValue(scene);
    vi.mocked(readOverview).mockImplementation(async (source) => {
      if (source.name.includes('poster-2'))
        throw new RequestError(
          'Blur covers this poster.',
          'UNREADABLE_DOCUMENT',
        );
      return { overview: overviewFixture('event'), timing_ms: 1 };
    });
    render(<NoticeInbox {...props()} />);
    await add(['board.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await screen.findByRole('button', { name: 'Upload replacement poster' });
    expect(screen.getAllByRole('article')).toHaveLength(1);
    fireEvent.click(
      screen.getByRole('button', { name: 'Upload replacement poster' }),
    );
    fireEvent.change(screen.getByLabelText('Upload replacement photo'), {
      target: { files: [file('closeup.png')] },
    });
    await screen.findByText('2 of 2 overviews ready');
    expect(detectPosters).toHaveBeenCalledOnce();
    expect(readOverview).toHaveBeenCalledTimes(3);
    await expandBundle(2);
    expect(
      screen.queryByRole('button', { name: 'Upload replacement poster' }),
    ).not.toBeInTheDocument();
  });
  it('never falls back to unsplit board reading when detection fails', async () => {
    vi.mocked(detectPosters).mockRejectedValue(
      new Error('Could not separate the posters.'),
    );
    render(<NoticeInbox {...props()} />);
    await add(['board.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await screen.findByRole('button', { name: 'Retry poster detection' });
    expect(
      screen.queryByRole('button', { name: 'Read full notice' }),
    ).not.toBeInTheDocument();
    expect(readOverview).not.toHaveBeenCalled();
    expect(analyzeImage).not.toHaveBeenCalled();
  });
  it('ignores late detection after removing its source photo', async () => {
    let resolve!: (scene: ReturnType<typeof posterFixture>) => void;
    vi.mocked(detectPosters).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    render(<NoticeInbox {...props()} />);
    await add(['board.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await waitFor(() => expect(detectPosters).toHaveBeenCalledOnce());
    const signal = vi.mocked(detectPosters).mock.calls[0][1];
    fireEvent.click(screen.getByRole('button', { name: 'Remove board.png' }));
    expect(signal.aborted).toBe(true);
    await act(async () => resolve(posterFixture()));
    expect(screen.queryByText('Your notices')).not.toBeInTheDocument();
    expect(readOverview).not.toHaveBeenCalled();
  });
  it('keeps full reading an explicit cached option when a quick overview fails', async () => {
    vi.mocked(readOverview).mockRejectedValue(
      new Error('The short reading did not finish'),
    );
    const p = props();
    render(<NoticeInbox {...p} />);
    await add(['hard.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    const fallback = await screen.findByRole('button', {
      name: 'Read full notice',
    });
    expect(analyzeImage).not.toHaveBeenCalled();
    fireEvent.click(fallback);
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledOnce());
    expect(analyzeImage).toHaveBeenCalledOnce();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open full instructions' }),
    );
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledTimes(2));
    expect(analyzeImage).toHaveBeenCalledOnce();
  });
  it('explains an early drop while settings are loading instead of silently losing it', () => {
    const view = render(<NoticeInbox {...props()} config={null} />);
    expect(screen.getByLabelText('Upload notice image')).toBeDisabled();
    fireEvent.drop(view.container.querySelector('.drop-zone')!, {
      dataTransfer: { files: [file('early.png')] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Upload settings are still loading',
    );
    expect(readOverview).not.toHaveBeenCalled();
  });
  it('uses an available slot for requested details without waiting for an unrelated overview', async () => {
    const pending: Array<(value: OverviewResult) => void> = [];
    vi.mocked(readOverview).mockImplementation(
      () => new Promise((resolve) => pending.push(resolve)),
    );
    const p = props();
    render(<NoticeInbox {...p} />);
    await add(['a.png', 'b.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read 2 notices' }));
    await waitFor(() => expect(readOverview).toHaveBeenCalledTimes(2));
    await act(async () =>
      pending[0]({ overview: overviewFixture(), timing_ms: 2 }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'View details' }),
    );
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledOnce());
    expect(analyzeImage).toHaveBeenCalledOnce();
    await act(async () =>
      pending[1]({ overview: overviewFixture('event'), timing_ms: 2 }),
    );
  });
  it('ranks personal priorities, limits summaries and makes skippable entries title-only without detail calls', async () => {
    const p = props();
    p.profile.categories.research = 'priority';
    p.profile.categories.events = 'avoid';
    const view = render(<NoticeInbox {...p} />);
    await add(['event.png', 'scholarship.png', 'research.png']);
    expect(readOverview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Read 3 notices' }));
    await screen.findByText('3 of 3 overviews ready');
    const articles = [
      ...view.container.querySelectorAll<HTMLElement>('.inbox-card'),
    ];
    expect(articles.map((a) => a.dataset.priority)).toEqual([
      'important',
      'potential',
      'skippable',
    ]);
    expect(articles[0].querySelectorAll('.inbox-facts button')).toHaveLength(1);
    expect(articles[1].querySelectorAll('.inbox-facts button')).toHaveLength(1);
    expect(articles[2].querySelector('.inbox-facts')).toBeNull();
    expect(screen.queryByText('Why this level?')).not.toBeInTheDocument();
    expect(articles[2].closest('details')).not.toHaveAttribute('open');
    expect(analyzeImage).not.toHaveBeenCalled();
    p.profile = {
      ...p.profile,
      categories: {
        ...p.profile.categories,
        events: 'priority',
        research: 'avoid',
      },
    };
    view.rerender(<NoticeInbox {...p} />);
    expect(view.container.querySelector('.inbox-card')).toHaveAttribute(
      'aria-label',
      'International student welcome session',
    );
    expect(readOverview).toHaveBeenCalledTimes(3);
  });
  it.each(['retry', 'remaining'])(
    'pauses on a real rate limit, preserves completed readings and clears the pause on %s',
    async (action) => {
      const pending: Array<{
        resolve: (value: OverviewResult) => void;
        reject: (error: Error) => void;
      }> = [];
      vi.mocked(readOverview).mockImplementation(
        () =>
          new Promise((resolve, reject) => pending.push({ resolve, reject })),
      );
      render(<NoticeInbox {...props()} />);
      await add(['a.png', 'b.png', 'c.png']);
      fireEvent.click(screen.getByRole('button', { name: 'Read 3 notices' }));
      await waitFor(() => expect(readOverview).toHaveBeenCalledTimes(2));
      await act(async () =>
        pending[0].reject(
          new RequestError('Wait a moment before trying again.', 'RATE_LIMIT'),
        ),
      );
      await screen.findByText(/Reading paused at the request limit/);
      await act(async () =>
        pending[1].resolve({
          overview: overviewFixture('scholarship'),
          timing_ms: 1,
        }),
      );
      await screen.findByRole('article');
      expect(readOverview).toHaveBeenCalledTimes(2);
      expect(detectPosters).toHaveBeenCalledTimes(3);
      fireEvent.click(
        screen.getByRole('button', {
          name: action === 'retry' ? 'Retry overview' : 'Read notice',
        }),
      );
      await waitFor(() => expect(readOverview).toHaveBeenCalledTimes(3));
      expect(
        screen.queryByText(/Reading paused at the request limit/),
      ).not.toBeInTheDocument();
      expect(vi.mocked(readOverview).mock.calls[2][0].name).toBe(
        action === 'retry' ? 'a.png-poster-1.jpg' : 'c.png-poster-1.jpg',
      );
      await act(async () =>
        pending[2].resolve({
          overview: overviewFixture('event'),
          timing_ms: 1,
        }),
      );
      expect(screen.getAllByRole('article')).toHaveLength(2);
    },
  );
  it('runs only two overview requests and isolates a failed image with an explicit single-image retry', async () => {
    const pending: Array<{
      resolve: (value: OverviewResult) => void;
      reject: (reason: unknown) => void;
    }> = [];
    vi.mocked(readOverview).mockImplementation(
      () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    );
    render(<NoticeInbox {...props()} />);
    await add(['a.png', 'b.png', 'c.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read 3 notices' }));
    await waitFor(() => expect(readOverview).toHaveBeenCalledTimes(2));
    await act(async () => {
      pending[0].reject(new Error('Rate limit reached'));
    });
    await waitFor(() => expect(readOverview).toHaveBeenCalledTimes(3));
    await act(async () => {
      pending[1].resolve({ overview: overviewFixture(), timing_ms: 2 });
      pending[2].resolve({ overview: overviewFixture('event'), timing_ms: 2 });
    });
    await screen.findByText('2 of 3 overviews ready · 1 failed');
    fireEvent.click(screen.getByRole('button', { name: 'Retry overview' }));
    await waitFor(() => expect(readOverview).toHaveBeenCalledTimes(4));
    expect(vi.mocked(readOverview).mock.calls[3][0].name).toBe(
      'a.png-poster-1.jpg',
    );
  });
  it('opens a linked fact through one explicit full request and caches it for reopening', async () => {
    const p = props();
    p.profile.categories.research = 'priority';
    const view = render(<NoticeInbox {...p} />);
    await add(['research.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await screen.findByText('1 of 1 overviews ready');
    fireEvent.click(
      screen.getByRole('button', { name: 'Apply September 1–20.' }),
    );
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledTimes(1));
    expect(p.onOpen.mock.calls[0][0]).toMatchObject({
      target: 'deadlines',
      file: expect.any(File),
    });
    expect(analyzeImage).toHaveBeenCalledTimes(1);
    view.rerender(<NoticeInbox {...p} active={false} />);
    view.rerender(<NoticeInbox {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await waitFor(() => expect(p.onOpen).toHaveBeenCalledTimes(2));
    expect(analyzeImage).toHaveBeenCalledTimes(1);
  });
  it('keeps uncertainty visible and unskippable even when every topic is avoided', async () => {
    const p = props();
    p.profile.categories.research = 'avoid';
    const overview = overviewFixture();
    overview.uncertainties = ['The last eligibility line is unreadable'];
    overview.coverage = 'limited';
    vi.mocked(readOverview).mockResolvedValue({ overview, timing_ms: 10 });
    const view = render(<NoticeInbox {...p} />);
    await add(['research.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await screen.findByText('Needs checking', { selector: 'span' });
    expect(
      view.container.querySelector(
        'article[data-priority="skippable"], .inbox-poster-region[data-priority="skippable"]',
      ),
    ).toBeNull();
    fireEvent.click(screen.getByText('Source & checks (1)'));
    expect(
      screen.getByText('The last eligibility line is unreadable'),
    ).toBeVisible();
  });
  it('cancels outstanding work, ignores late responses and releases image URLs on removal', async () => {
    let settle!: (value: OverviewResult) => void;
    vi.mocked(readOverview).mockImplementation(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    render(<NoticeInbox {...props()} />);
    await add(['a.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await waitFor(() => expect(readOverview).toHaveBeenCalledOnce());
    const signal = vi.mocked(readOverview).mock.calls[0][1];
    fireEvent.click(screen.getByRole('button', { name: 'Stop reading' }));
    expect(signal.aborted).toBe(true);
    await act(async () =>
      settle({ overview: overviewFixture(), timing_ms: 3 }),
    );
    expect(screen.queryByText('Your notices')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.png' }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:notice');
  });
  it('accepts multiple files, rejects duplicates and invalid types, and preserves the other selections', async () => {
    render(<NoticeInbox {...props()} />);
    await add(['a.png', 'b.png']);
    expect(screen.getByLabelText('Upload notice image')).toHaveAttribute(
      'multiple',
    );
    fireEvent.change(screen.getByLabelText('Upload notice image'), {
      target: { files: [file('a.png')] },
    });
    await screen.findByText('a.png is already in this collection.');
    fireEvent.change(screen.getByLabelText('Upload notice image'), {
      target: {
        files: [new File(['bad'], 'bad.jpg', { type: 'application/pdf' })],
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a JPG');
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(2);
    expect(readOverview).not.toHaveBeenCalled();
  });
});
