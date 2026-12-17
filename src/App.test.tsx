// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { installBrowserFileAPIs } from '../tests/browserFiles';
import { overviewFixture } from '../tests/overviewFixture';
import { posterFixture } from '../tests/posterFixture';
import { demos, fact } from '../shared/fixtures';
import { classifyNotice } from '../shared/priority';
import type { PublicConfig } from '../shared/schema';
import { blankProfile } from '../shared/profile';
import {
  saveInstruction,
  listSavedInstructionPage,
  getSavedInstruction,
  updateSavedProgress,
  deleteSavedInstruction,
} from './savedInstructions';

vi.mock('./imageUpload', async (original) => ({
  ...(await original<typeof import('./imageUpload')>()),
  createImagePreview: vi.fn(async (file: File) => file),
  prepareOverviewUpload: vi.fn(async (file: File) => file),
  preparePosterUpload: vi.fn(async (file: File) => ({
    file,
    width: 1200,
    height: 1600,
  })),
  cropPoster: vi.fn(async (file: File) => file),
}));
vi.mock('./savedInstructions', () => ({
  saveInstruction: vi.fn(),
  listSavedInstructionPage: vi.fn(),
  getSavedInstruction: vi.fn(),
  updateSavedProgress: vi.fn(),
  exportSavedInstructions: vi.fn(),
  importSavedInstructions: vi.fn(),
  deleteSavedInstruction: vi.fn(),
}));

const config: PublicConfig = {
  live_available: true,
  debug_enabled: false,
  comparison_enabled: false,
  models: [],
  max_image_bytes: 1024 * 1024,
};
const fetchMock = vi.fn<typeof fetch>();
const originalShowModal = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  'showModal',
);
const originalClose = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  'close',
);
function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
function setupFetch(
  analyzeResponse?: () => Promise<Response>,
  nextConfig = config,
) {
  fetchMock.mockImplementation(async (url) => {
    if (url === '/api/config') return json(nextConfig);
    if (url === '/api/posters') return json(posterFixture());
    if (url === '/api/demos')
      return json(
        demos.map(({ id, title, description, image_url }) => ({
          id,
          title,
          description,
          image_url,
        })),
      );
    if (url === '/api/overview')
      return json({ overview: overviewFixture(), timing_ms: 150 });
    if (url === '/api/analyze')
      return analyzeResponse
        ? analyzeResponse()
        : json({ analysis: demos[0].analysis, debug: null, synthetic: false });
    if (typeof url === 'string' && url.startsWith('/api/demo/'))
      return json({
        analysis: demos[0].analysis,
        debug: null,
        synthetic: true,
      });
    return json(
      { error: { code: 'UNEXPECTED', message: 'Unexpected endpoint' } },
      404,
    );
  });
}
async function upload(
  file = new File(['notice'], 'notice.png', { type: 'image/png' }),
  maxBytes = config.max_image_bytes,
) {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Upload Image' })).toBeEnabled(),
  );
  fireEvent.change(screen.getByLabelText('Upload notice image'), {
    target: { files: [file] },
  });
  if (
    file.size &&
    file.size <= maxBytes &&
    (!file.type || file.type.startsWith('image/'))
  )
    await screen.findByAltText('Preview of the selected notice');
  else await screen.findByRole('alert');
}

async function openUploadedDetails() {
  if (screen.queryByRole('button', { name: 'Read notice' })) {
    fireEvent.click(screen.getByRole('button', { name: 'Read notice' }));
    await screen.findByText('1 of 1 overviews ready');
    fireEvent.click(
      await screen.findByRole('button', {
        name: /^Show overview: Poster 1:/,
      }),
    );
  }
}

beforeEach(() => {
  installBrowserFileAPIs();
  vi.mocked(saveInstruction).mockReset();
  vi.mocked(listSavedInstructionPage)
    .mockReset()
    .mockResolvedValue({ entries: [], nextCursor: null, total: 0 });
  vi.mocked(getSavedInstruction).mockReset();
  vi.mocked(updateSavedProgress).mockReset();
  vi.mocked(deleteSavedInstruction).mockReset().mockResolvedValue(undefined);
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.removeProperty('font-size');
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:local-notice');
      static revokeObjectURL = vi.fn();
    },
  );
  setupFetch();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  if (originalShowModal)
    Object.defineProperty(
      HTMLDialogElement.prototype,
      'showModal',
      originalShowModal,
    );
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  if (originalClose)
    Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

describe('notice upload and processing', () => {
  it('still invites priority setup when only a study level has been provided', () => {
    localStorage.setItem(
      'visnotice-profile-v1',
      JSON.stringify({
        version: 1,
        profile: { ...blankProfile(), study_level: 'undergraduate' },
        feedback: [],
      }),
    );
    render(<App />);
    expect(
      screen.getByRole('button', { name: 'Set up priorities' }),
    ).toBeVisible();
  });
  it('offers first-time priority setup without blocking uploads and reflects saved interests on return', async () => {
    render(<App />);
    const setup = screen.getByRole('button', { name: 'Set up priorities' });
    expect(setup).toBeVisible();
    expect(screen.getByText(/You can skip this/)).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Upload Image' }),
      ).toBeEnabled(),
    );
    fireEvent.click(setup);
    expect(screen.getByLabelText('Research opportunities')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Research opportunities'), {
      target: { value: 'priority' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Your priorities are ready')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Set up priorities' }),
    ).not.toBeInTheDocument();
    expect(
      JSON.parse(localStorage.getItem('visnotice-profile-v1')!).profile
        .categories.research,
    ).toBe('priority');
    expect(screen.getByRole('button', { name: 'Upload Image' })).toBeEnabled();
  });
  it('enables and processes uploads while optional examples are still pending', async () => {
    const respond = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, init) =>
      url === '/api/demos'
        ? new Promise<Response>(() => {})
        : respond(url, init),
    );
    render(<App />);
    await upload();
    expect(screen.getByAltText('Preview of the selected notice')).toBeVisible();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', {
      name: demos[0].analysis.document.title_english,
    });
    expect(
      fetchMock.mock.calls.filter(([url]) => url === '/api/analyze'),
    ).toHaveLength(1);
  });
  it('keeps the poster priority when the full reading finds different topics', async () => {
    const profile = blankProfile();
    profile.categories.support = 'interested';
    profile.categories.research = 'avoid';
    profile.categories.funding = 'avoid';
    localStorage.setItem(
      'visnotice-profile-v1',
      JSON.stringify({ version: 1, profile, feedback: [] }),
    );
    const analysis = demos[0].analysis;
    expect(classifyNotice(analysis, profile).level).toBe('skippable');
    setupFetch(async () => json({ analysis, debug: null, synthetic: false }));
    const respond = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, init) => {
      if (url !== '/api/overview') return respond(url, init);
      const overview = overviewFixture();
      overview.topics = [{ category: 'support', point: 0 }];
      overview.points = overview.points.filter(
        ({ section }) => section !== 'deadlines',
      );
      overview.audience!.point = 1;
      return Promise.resolve(json({ overview, timing_ms: 150 }));
    });
    render(<App />);
    await upload();
    await openUploadedDetails();
    expect(screen.getByRole('article')).toHaveAttribute(
      'data-priority',
      'potential',
    );

    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    const importance = await screen.findByRole('note', {
      name: 'Notice importance',
    });
    expect(
      within(importance).getByText('Potentially important', { exact: true }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Back to notices' }));
    expect(
      await screen.findByRole('button', { name: /^Show overview: Poster 1:/ }),
    ).toHaveAttribute('data-priority', 'potential');
  });
  it('shows a newly read requirement and change while keeping a skipped poster badge', async () => {
    const profile = blankProfile();
    profile.categories.research = 'avoid';
    localStorage.setItem(
      'visnotice-profile-v1',
      JSON.stringify({ version: 1, profile, feedback: [] }),
    );
    const analysis = structuredClone(demos[0].analysis);
    const requirement = fact('Bring your student ID.', '학생증을 지참하세요.');
    const change = fact(
      'The meeting moved to Room 204.',
      '회의 장소는 204호로 변경되었습니다.',
    );
    analysis.requirements.push(requirement);
    analysis.warnings.push(change);
    analysis.priority_signals.push(
      {
        kind: 'obligation',
        fact_ids: [requirement.id],
        action_ids: [],
        source_quote: requirement.source_quote,
        certainty: 'confirmed',
        reason: null,
      },
      {
        kind: 'consequential_change',
        fact_ids: [change.id],
        action_ids: [],
        source_quote: change.source_quote,
        certainty: 'confirmed',
        reason: null,
      },
    );
    setupFetch(async () => json({ analysis, debug: null, synthetic: false }));
    render(<App />);
    await upload();
    await openUploadedDetails();
    const overview = screen.getByRole('article');
    expect(overview).toHaveAttribute('data-priority', 'skippable');
    fireEvent.click(
      within(overview).getByRole('button', { name: overviewFixture().title }),
    );

    const importance = await screen.findByRole('note', {
      name: 'Notice importance',
    });
    expect(
      within(importance).getByText('Can be skipped', { exact: true }),
    ).toBeVisible();
    const highlights = within(
      screen.getByRole('region', {
        name: 'Requirements and changes from the poster',
      }),
    );
    const requirementLink = highlights.getByRole('link', {
      name: requirement.text,
    });
    expect(requirementLink).toBeVisible();
    expect(highlights.getByRole('link', { name: change.text })).toBeVisible();
    fireEvent.click(requirementLink);
    expect(
      screen
        .getAllByRole('button', { name: `Check source: ${requirement.text}` })
        .some((button) => button.closest('details')?.open),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Back to notices' }));
    expect(
      await screen.findByRole('button', { name: /^Show overview: Poster 1:/ }),
    ).toHaveAttribute('data-priority', 'skippable');
  });
  it('shows configuration failure without waiting for a stalled example request', async () => {
    fetchMock.mockImplementation((url) =>
      url === '/api/config'
        ? Promise.reject(new Error('Connection failed'))
        : new Promise<Response>(() => {}),
    );
    render(<App />);
    expect(
      await screen.findByText(/couldn’t load the application settings/),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Upload Image' })).toBeDisabled();
  });
  it('opens appearance settings and returns to the selected photo without processing it', async () => {
    render(<App />);
    await upload();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('heading', { name: 'Settings' })).toHaveFocus();
    expect(
      screen.queryByRole('button', { name: 'View details' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Your priorities')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Anything else we should consider?'),
    ).toHaveValue('');
    expect(document.querySelector('.settings-profile')).not.toHaveAttribute(
      'open',
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Extra large' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus();
    expect(
      screen.getByAltText('Preview of the selected notice'),
    ).toHaveAttribute('src', 'blob:local-notice');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement.style.fontSize).toBe('20px');
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/analyze')).toBe(
      false,
    );
  });

  it('keeps the current result and checklist when visiting settings', async () => {
    render(<App />);
    await upload();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', {
      name: demos[0].analysis.document.title_english,
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Application form' }));
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(
      screen.getByRole('checkbox', { name: 'Application form' }),
    ).toBeChecked();
    expect(
      screen.getByRole('heading', {
        name: demos[0].analysis.document.title_english,
      }),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([url]) => url === '/api/analyze'),
    ).toHaveLength(1);
  });

  it('returns to the existing saved library without reloading its entries', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Saved instructions' }));
    await screen.findByRole('heading', { name: 'No saved instructions yet.' });
    expect(listSavedInstructionPage).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(
      screen.getByRole('heading', { name: 'No saved instructions yet.' }),
    ).toBeInTheDocument();
    expect(listSavedInstructionPage).toHaveBeenCalledOnce();
  });

  it('shows an immediate offline installation failure after mounting', async () => {
    vi.stubEnv('PROD', true);
    const previous = Object.getOwnPropertyDescriptor(
      navigator,
      'serviceWorker',
    );
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi
          .fn()
          .mockRejectedValue(new Error('private browser details')),
      },
    });
    try {
      render(<App />);
      await screen.findByText(
        'Offline access could not be enabled. Saved notices still open while this page is available.',
      );
      expect(
        screen.queryByText('private browser details'),
      ).not.toBeInTheDocument();
    } finally {
      if (previous) Object.defineProperty(navigator, 'serviceWorker', previous);
      else Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });
  it('locks checklist edits until an explicit save commits', async () => {
    let commit!: (value: Awaited<ReturnType<typeof saveInstruction>>) => void;
    vi.mocked(saveInstruction).mockImplementation(
      () =>
        new Promise((resolve) => {
          commit = resolve;
        }),
    );
    render(<App />);
    await upload();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', {
      name: demos[0].analysis.document.title_english,
    });
    const checkbox = screen.getByRole('checkbox', { name: 'Application form' });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'Save instructions' }));
    expect(checkbox).toBeDisabled();
    expect(checkbox).toBeChecked();
    const payload = vi.mocked(saveInstruction).mock.calls[0][0];
    commit({
      ...payload,
      checkedDocumentIds: payload.checkedDocumentIds ?? [],
      id: 'saved-entry',
      createdAt: '2026-10-13T00:00:00Z',
    });
    await screen.findByText('Saved on this device.');
    expect(checkbox).toBeEnabled();
  });
  it('uses UniVis branding and removes the introductory paragraph', () => {
    render(<App />);
    expect(screen.getByRole('link', { name: 'UniVis home' })).toHaveTextContent(
      'UniVis',
    );
    expect(
      screen.queryByText(/Take a photo or upload a Korean notice/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/See what to do, in English/),
    ).not.toBeInTheDocument();
  });
  it('saves only when chosen, preserves the original photo, and reopens without another analysis', async () => {
    const photo = new File(['original phone photo'], 'phone.jpg', {
      type: 'image/jpeg',
    });
    const result = {
      analysis: demos[0].analysis,
      debug: null,
      synthetic: false,
    };
    const entry = {
      id: 'saved-1',
      createdAt: '2026-10-05T00:00:00.000Z',
      result,
      image: photo,
      imageName: photo.name,
      checkedDocumentIds: [],
    };
    vi.mocked(saveInstruction).mockResolvedValue(entry);
    render(<App />);
    await upload(photo);
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', {
      name: result.analysis.document.title_english,
    });
    expect(saveInstruction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save instructions' }));
    await screen.findByText('Saved on this device.');
    expect(saveInstruction).toHaveBeenCalledWith({
      result,
      image: photo,
      imageName: 'phone.jpg',
      checkedDocumentIds: [],
    });
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
    vi.mocked(listSavedInstructionPage).mockResolvedValue({
      entries: [
        {
          id: entry.id,
          createdAt: entry.createdAt,
          title: result.analysis.document.title_english,
          imageName: entry.imageName,
          synthetic: false,
          thumbnail: null,
          unreadableMessage: null,
        },
      ],
      nextCursor: null,
      total: 1,
    });
    vi.mocked(getSavedInstruction).mockResolvedValue(entry);
    fireEvent.click(screen.getByRole('button', { name: 'Saved instructions' }));
    await screen.findByRole('heading', {
      name: 'Saved instructions',
    });
    fireEvent.click(
      await screen.findByRole('button', { name: /Open instructions/ }),
    );
    await screen.findByRole('heading', {
      name: result.analysis.document.title_english,
    });
    expect(
      fetchMock.mock.calls.filter(([url]) => url === '/api/analyze'),
    ).toHaveLength(1);
    expect(URL.createObjectURL).toHaveBeenLastCalledWith(photo);
    expect(screen.getByAltText('Source notice preview')).toHaveAttribute(
      'src',
      'blob:local-notice',
    );
  });
  it('keeps the instructions available when saving fails and permits retry', async () => {
    vi.mocked(saveInstruction).mockRejectedValue(
      new Error('Storage is full. Delete a saved notice and try again.'),
    );
    render(<App />);
    await upload();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', {
      name: demos[0].analysis.document.title_english,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save instructions' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Storage is full',
    );
    expect(
      screen.getByRole('heading', {
        name: demos[0].analysis.document.title_english,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Saved on this device.')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Save instructions' }),
    ).toBeEnabled();
  });
  it('shows a preview before requesting analysis and sends the actual file as multipart', async () => {
    render(<App />);
    const file = new File(['original image bytes'], 'notice.webp', {
      type: 'image/webp',
    });
    await upload(file);
    expect(
      screen.getByAltText('Preview of the selected notice'),
    ).toHaveAttribute('src', 'blob:local-notice');
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/analyze')).toBe(
      false,
    );
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Build a student research team',
      }),
    ).toBeInTheDocument();
    const request = fetchMock.mock.calls.find(
      ([url]) => url === '/api/analyze',
    );
    expect(request?.[1]?.body).toBeInstanceOf(FormData);
    expect((request?.[1]?.body as FormData).get('image')).toBe(file);
    expect(screen.queryByText(/Sample notice ·/)).not.toBeInTheDocument();
    expect(screen.getByAltText('Source notice preview')).toHaveAttribute(
      'src',
      'blob:local-notice',
    );
  });

  it('rejects unsupported types and empty or oversized files before any API call', async () => {
    render(<App />);
    await upload(new File(['pdf'], 'notice.jpg', { type: 'application/pdf' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose a JPG, JPEG, PNG, or WEBP',
    );
    await upload(new File([], 'notice.jpg', { type: 'image/jpeg' }));
    expect(screen.getByRole('alert')).toHaveTextContent('nonempty image');
    await upload(
      new File([new Uint8Array(config.max_image_bytes + 1)], 'notice.png', {
        type: 'image/png',
      }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('up to 1 MB');
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/analyze')).toBe(
      false,
    );
  });

  it('keeps the uploaded photo and supports retry after a network failure', async () => {
    let attempts = 0;
    setupFetch(async () => {
      if (++attempts === 1) throw new TypeError('Failed to fetch');
      return json({
        analysis: demos[2].analysis,
        debug: null,
        synthetic: false,
      });
    });
    render(<App />);
    await upload();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'couldn’t connect to the server',
    );
    expect(
      screen.getByAltText('Preview of the selected notice'),
    ).toBeInTheDocument();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Join the international student welcome session',
      }),
    ).toBeInTheDocument();
  });

  it('shows an understandable API error and never substitutes a synthetic demo', async () => {
    setupFetch(async () =>
      json(
        {
          error: {
            code: 'UNREADABLE',
            message: 'Try another photo closer to the poster with less glare.',
          },
        },
        422,
      ),
    );
    render(<App />);
    await upload();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'closer to the poster with less glare',
    );
    expect(
      screen.queryByRole('heading', { name: 'Build a student research team' }),
    ).not.toBeInTheDocument();
  });

  it('rejects malformed model result envelopes', async () => {
    setupFetch(async () => json({ analysis: { title: 'Do not render me' } }));
    render(<App />);
    await upload();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'could not be validated',
    );
    expect(screen.queryByText('Do not render me')).not.toBeInTheDocument();
  });

  it('identifies sample notices and makes their original source available', async () => {
    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Research recruitment/ }),
    );
    expect(
      await screen.findByText('Sample notice · Made for this demo.'),
    ).toBeInTheDocument();
    expect(screen.getByAltText('Source notice preview')).toHaveAttribute(
      'src',
      '/demos/research.svg',
    );
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/analyze')).toBe(
      false,
    );
    expect(screen.queryByText('Research controls')).not.toBeInTheDocument();
  });

  it('cancels processing without fake percentages or stale results', async () => {
    let resolveRequest: (response: Response) => void = () => undefined;
    setupFetch(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<App />);
    await upload();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(screen.getByText('Preparing full instructions…')).toBeVisible();
    expect(
      screen.getByText('Preparing full instructions…').parentElement,
    ).not.toHaveTextContent(/\d+%/);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => url === '/api/analyze')).toBe(
        true,
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    resolveRequest(
      json({ analysis: demos[0].analysis, debug: null, synthetic: false }),
    );
    await waitFor(() =>
      expect(
        screen.queryByText('Preparing full instructions…'),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole('heading', { name: 'Build a student research team' }),
    ).not.toBeInTheDocument();
  });

  it('does not offer live analysis or model comparisons when disabled by the server', async () => {
    setupFetch(undefined, { ...config, live_available: false });
    render(<App />);
    await upload();
    expect(screen.getByRole('button', { name: 'Read notice' })).toBeDisabled();
    expect(
      screen.getByText(/Photo analysis is unavailable/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Compare models')).not.toBeInTheDocument();
  });

  it('opens live camera separately from the ordinary image picker and previews a confirmed capture before analysis', async () => {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.setAttribute('open', '');
        },
      },
      close: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.removeAttribute('open');
        },
      },
    });
    const stop = vi.fn();
    const track = Object.assign(new EventTarget(), { stop });
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('ImageCapture', undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback) =>
        callback(new Blob(['camera image'], { type: 'image/jpeg' })),
    );
    render(<App />);
    const regularUpload = screen.getByLabelText('Upload notice image');
    expect(
      screen.queryByLabelText('Take notice photo'),
    ).not.toBeInTheDocument();
    expect(regularUpload).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    );
    expect(regularUpload).not.toHaveAttribute('capture');
    expect(regularUpload).toHaveAttribute('multiple');
    const uploadClick = vi.spyOn(regularUpload, 'click');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Take Photo' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Take Photo' }));
    const dialog = screen.getByRole('dialog', { name: 'Take a notice photo' });
    const video = within(dialog).getByLabelText('Live camera preview');
    await waitFor(() =>
      expect((video as HTMLVideoElement).srcObject).toBe(stream),
    );
    Object.defineProperties(video, {
      videoWidth: { value: 2560 },
      videoHeight: { value: 1920 },
    });
    fireEvent.canPlay(video);
    expect(uploadClick).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Capture photo' }),
    );
    await within(dialog).findByAltText('Captured notice photo');
    expect(
      screen.queryByAltText('Preview of the selected notice'),
    ).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use photo' }));
    expect(
      await screen.findByAltText('Preview of the selected notice'),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/analyze')).toBe(
      false,
    );
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Take Photo' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Take Photo' }));
    expect(
      screen.getByRole('dialog', { name: 'Take a notice photo' }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Cancel',
      }),
    );
    expect(
      screen.getByAltText('Preview of the selected notice'),
    ).toBeInTheDocument();
  });

  it('accepts a phone photo whose browser omits the MIME type, while keeping unsupported declared types rejected', async () => {
    render(<App />);
    await upload(new File(['phone photo'], 'PHOTO.JPEG', { type: '' }));
    expect(
      screen.getByAltText('Preview of the selected notice'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await openUploadedDetails();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Build a student research team',
      }),
    ).toBeInTheDocument();
    const request = fetchMock.mock.calls.find(
      ([url]) => url === '/api/analyze',
    );
    const uploaded = (request?.[1]?.body as FormData).get('image') as File;
    expect(uploaded.type).toBe('image/jpeg');
    expect(uploaded.size).toBe('phone photo'.length);
  });

  it('explains local preparation for a large phone photo while showing the original preview', async () => {
    setupFetch(undefined, { ...config, max_image_bytes: 25 * 1024 * 1024 });
    render(<App />);
    await upload(
      new File([new Uint8Array(4_000_001)], 'photo.jpg', {
        type: 'image/jpeg',
      }),
      25 * 1024 * 1024,
    );
    expect(
      screen.getByText(
        'Large photos are compressed for analysis. This preview shows the original.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByAltText('Preview of the selected notice'),
    ).toHaveAttribute('src', 'blob:local-notice');
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/analyze')).toBe(
      false,
    );
  });
});
