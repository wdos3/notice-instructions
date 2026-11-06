// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  act,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoticeInbox } from './components/NoticeInbox';
import { analyzeImage, readOverview } from './api';
import { blankProfile } from '../shared/profile';
import { demos } from '../shared/fixtures';
import { overviewFixture } from '../tests/overviewFixture';
import { installBrowserFileAPIs } from '../tests/browserFiles';
import type { OverviewResult } from '../shared/overview';

vi.mock('./imageUpload', async (original) => ({
  ...(await original<typeof import('./imageUpload')>()),
  createImagePreview: vi.fn(async (file: File) => file),
  prepareOverviewUpload: vi.fn(async (file: File) => file),
}));
vi.mock('./api', () => ({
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
beforeEach(() => {
  installBrowserFileAPIs();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:notice');
      static revokeObjectURL = vi.fn();
    },
  );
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('multiple-notice inbox', () => {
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
    expect(articles[0].querySelectorAll('.inbox-overview button')).toHaveLength(
      3,
    );
    expect(articles[1].querySelectorAll('.inbox-overview button')).toHaveLength(
      1,
    );
    expect(articles[2].querySelector('.inbox-overview')).toBeNull();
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
    expect(vi.mocked(readOverview).mock.calls[3][0].name).toBe('a.png');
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
      view.container.querySelector('[data-priority="skippable"]'),
    ).toBeNull();
    fireEvent.click(screen.getByText('Why this level?'));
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
