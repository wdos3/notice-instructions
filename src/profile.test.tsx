// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { ProfileSettings } from './components/ProfileSettings';
import {
  PROFILE_STORAGE_KEY,
  useUserProfile,
  noticeFeedbackKey,
} from './profile';
import { blankProfile, hasPreferences } from '../shared/profile';
import { demos } from '../shared/fixtures';

function Editor({ available = true }: { available?: boolean }) {
  const personal = useUserProfile();
  return (
    <ProfileSettings
      profile={personal.profile}
      onChange={personal.updateProfile}
      onClear={personal.clear}
      error={personal.error}
      interpretAvailable={available}
    />
  );
}
const interpreted = {
  suggestions: [
    {
      label: 'Paid AI research',
      category: 'research',
      preference: 'priority',
      keywords: ['AI'],
      requires_funding: true,
      source_text: 'paid AI research',
    },
  ],
  unresolved: ['Location is not automatically matched.'],
};
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe('optional profile settings', () => {
  it('starts blank and does not write an assumed profile', () => {
    render(<Editor />);
    expect(screen.getByLabelText('Research opportunities')).toHaveValue(
      'unset',
    );
    expect(screen.getByLabelText('Current study level (optional)')).toHaveValue(
      '',
    );
    expect(
      screen.getByLabelText('Anything else we should consider?'),
    ).toHaveValue('');
    expect(localStorage.getItem(PROFILE_STORAGE_KEY)).toBeNull();
  });
  it('persists explicit categories, study level and notes without treating notes as active rules', () => {
    const view = render(<Editor />);
    fireEvent.change(screen.getByLabelText('Research opportunities'), {
      target: { value: 'priority' },
    });
    fireEvent.change(screen.getByLabelText('Current study level (optional)'), {
      target: { value: 'masters' },
    });
    fireEvent.change(
      screen.getByLabelText('Anything else we should consider?'),
      { target: { value: 'I need funding.' } },
    );
    view.unmount();
    render(<Editor />);
    expect(screen.getByLabelText('Research opportunities')).toHaveValue(
      'priority',
    );
    const saved = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!);
    expect(saved.profile).toMatchObject({
      study_level: 'masters',
      notes: 'I need funding.',
      goals: [],
    });
  });
  it('saves separate presets, loads the full priority setup after remount, and updates a named preset', () => {
    const active = blankProfile();
    active.categories.research = 'priority';
    active.study_level = 'masters';
    active.notes = 'I need paid AI research.';
    active.goals = [
      {
        label: 'Paid AI research',
        category: 'research',
        preference: 'priority',
        keywords: ['AI'],
        requires_funding: true,
      },
    ];
    const feedback = [{ key: 'a'.repeat(64), value: 'less' }];
    localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({ version: 1, profile: active, feedback }),
    );

    const settings = render(<Editor />);
    const research = () => screen.getByLabelText('Research opportunities');
    const studyLevel = () =>
      screen.getByLabelText('Current study level (optional)');
    const name = () => screen.getByLabelText('Preset name');
    fireEvent.change(name(), { target: { value: ' Research setup ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save preset' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved “Research setup”.',
    );

    fireEvent.change(research(), { target: { value: 'avoid' } });
    fireEvent.change(studyLevel(), { target: { value: 'not_student' } });
    fireEvent.change(name(), { target: { value: 'Career setup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save preset' }));
    settings.unmount();
    render(<Editor />);

    const selectPreset = (key: string) =>
      fireEvent.change(screen.getByLabelText('Saved presets'), {
        target: { value: key },
      });
    selectPreset('research setup');
    fireEvent.click(screen.getByRole('button', { name: 'Load preset' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loaded “Research setup”.',
    );
    expect(research()).toHaveValue('priority');
    expect(studyLevel()).toHaveValue('masters');
    expect(JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!)).toEqual({
      version: 1,
      profile: active,
      feedback,
    });

    fireEvent.change(research(), { target: { value: 'interested' } });
    fireEvent.change(name(), { target: { value: 'Research setup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update preset' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Updated “Research setup”.',
    );
    selectPreset('career setup');
    fireEvent.click(screen.getByRole('button', { name: 'Load preset' }));
    expect(research()).toHaveValue('avoid');
    expect(studyLevel()).toHaveValue('not_student');
    selectPreset('research setup');
    fireEvent.click(screen.getByRole('button', { name: 'Load preset' }));
    expect(research()).toHaveValue('interested');
  });
  it('renames, overwrites, and removes the selected preset without creating a duplicate', () => {
    const view = render(<Editor />);
    const research = () => screen.getByLabelText('Research opportunities');
    const select = () => screen.getByLabelText('Saved presets');
    const button = (name: string) => screen.getByRole('button', { name });
    const save = (name: string, priority: string) => {
      fireEvent.change(research(), { target: { value: priority } });
      fireEvent.change(screen.getByLabelText('Preset name'), {
        target: { value: name },
      });
      fireEvent.click(button('Save preset'));
    };
    save('Research setup', 'priority');
    save('Career setup', 'avoid');
    fireEvent.change(select(), { target: { value: 'research setup' } });

    fireEvent.click(button('Rename preset'));
    const newName = screen.getByLabelText('New preset name');
    expect(newName).toHaveFocus();
    fireEvent.change(newName, { target: { value: 'career setup' } });
    fireEvent.click(button('Save name'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A preset already uses that name.',
    );
    fireEvent.change(newName, { target: { value: 'Graduate research' } });
    fireEvent.click(button('Save name'));
    expect(select()).toHaveValue('graduate research');
    expect(
      screen.queryByRole('option', { name: 'Research setup' }),
    ).not.toBeInTheDocument();
    fireEvent.click(button('Load preset'));
    expect(research()).toHaveValue('priority');

    fireEvent.change(research(), { target: { value: 'interested' } });
    expect(screen.getByLabelText('Preset name')).toHaveValue('');
    fireEvent.click(button('Overwrite preset'));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Updated “Graduate research”.',
    );
    expect(
      screen.getAllByRole('option', { name: 'Graduate research' }),
    ).toHaveLength(1);
    fireEvent.change(select(), { target: { value: 'career setup' } });
    fireEvent.click(button('Remove preset'));
    expect(research()).toHaveValue('interested');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Removed “Career setup”.',
    );

    view.unmount();
    render(<Editor />);
    expect(
      screen.queryByRole('option', { name: 'Career setup' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('option', { name: 'Graduate research' }),
    ).toHaveLength(1);
    fireEvent.change(research(), { target: { value: 'unset' } });
    fireEvent.change(select(), { target: { value: 'graduate research' } });
    fireEvent.click(button('Load preset'));
    expect(research()).toHaveValue('interested');
  });
  it('sends only explicitly submitted notes and keeps interpreted drafts inactive until reviewed', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(interpreted));
    vi.stubGlobal('fetch', fetcher);
    render(<Editor />);
    fireEvent.change(
      screen.getByLabelText('Anything else we should consider?'),
      { target: { value: 'I need paid AI research.' } },
    );
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Interpret text' }));
    await screen.findByDisplayValue('Paid AI research');
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
      text: 'I need paid AI research.',
    });
    expect(
      JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!).profile.goals,
    ).toEqual([]);
    fireEvent.change(screen.getByLabelText('Goal name'), {
      target: { value: 'My AI goal' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Apply reviewed goals' }),
    );
    const stored = JSON.parse(
      localStorage.getItem(PROFILE_STORAGE_KEY)!,
    ).profile;
    expect(stored.goals[0]).toMatchObject({
      label: 'My AI goal',
      category: 'research',
      keywords: ['AI'],
      requires_funding: true,
    });
    expect(stored.unresolved).toEqual(interpreted.unresolved);
    expect(stored.drafts).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('rejects an interpretation with fabricated supporting text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json(interpreted)),
    );
    render(<Editor />);
    fireEvent.change(
      screen.getByLabelText('Anything else we should consider?'),
      { target: { value: 'Sports only.' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Interpret text' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'supporting words',
    );
    expect(
      JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!).profile.goals,
    ).toEqual([]);
  });
  it('allows manual goals and editing/removal without interpretation access', () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<Editor available={false} />);
    expect(
      screen.getByRole('button', { name: 'Interpret text' }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Add a goal manually' }),
    );
    expect(
      screen.getByRole('button', { name: 'Apply reviewed goals' }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Category', { exact: true }), {
      target: { value: 'sports' },
    });
    fireEvent.change(screen.getByLabelText('Goal name'), {
      target: { value: 'Campus sport' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Apply reviewed goals' }),
    );
    expect(screen.getByText('Campus sport')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Edit applied goals' }));
    fireEvent.change(screen.getByLabelText('Goal name'), {
      target: { value: 'Changed draft' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Discard suggestions' }),
    );
    expect(screen.getByText('Campus sport')).toBeVisible();
    expect(screen.queryByText('Changed draft')).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('ignores a late interpretation after note changes or cancellation', async () => {
    let resolve!: (value: Response) => void;
    const fetcher = vi.fn(
      (_url: RequestInfo | URL, _options?: RequestInit) =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    );
    vi.stubGlobal('fetch', fetcher);
    render(<Editor />);
    fireEvent.change(
      screen.getByLabelText('Anything else we should consider?'),
      { target: { value: 'I need paid AI research.' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Interpret text' }));
    fireEvent.change(
      screen.getByLabelText('Anything else we should consider?'),
      { target: { value: 'Different needs.' } },
    );
    await act(async () => resolve(Response.json(interpreted)));
    expect(
      JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!).profile.drafts,
    ).toBeNull();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
  it('clears profile and feedback while preserving appearance preferences', () => {
    localStorage.setItem('visnotice-theme', 'dark');
    localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        profile: { ...blankProfile(), study_level: 'masters' },
        feedback: [{ key: 'a'.repeat(64), value: 'more' }],
      }),
    );
    render(<Editor />);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Clear profile and relevance feedback',
      }),
    );
    expect(screen.getByLabelText('Current study level (optional)')).toHaveValue(
      '',
    );
    expect(localStorage.getItem(PROFILE_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem('visnotice-theme')).toBe('dark');
  });
  it('keeps session edits usable and reports blocked storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(<Editor />);
    fireEvent.change(screen.getByLabelText('Research opportunities'), {
      target: { value: 'priority' },
    });
    expect(screen.getByLabelText('Research opportunities')).toHaveValue(
      'priority',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('session only');
  });
  it('surfaces corrupt profile data and permits a clean replacement', () => {
    localStorage.setItem(PROFILE_STORAGE_KEY, '{"version":999}');
    render(<Editor />);
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read');
    fireEvent.change(screen.getByLabelText('Research opportunities'), {
      target: { value: 'interested' },
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!).version).toBe(
      1,
    );
  });
  it('does not activate an arbitrary text note', () => {
    const { result } = renderHook(() => useUserProfile());
    act(() => {
      result.current.updateProfile({
        ...result.current.profile,
        notes: 'Make everything green',
      });
    });
    expect(hasPreferences(result.current.profile)).toBe(false);
  });
  it('removes the last applied goal without clearing category choices', () => {
    render(<Editor available={false} />);
    fireEvent.change(screen.getByLabelText('Research opportunities'), {
      target: { value: 'priority' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Add a goal manually' }),
    );
    fireEvent.change(screen.getByLabelText('Category', { exact: true }), {
      target: { value: 'sports' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Apply reviewed goals' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit applied goals' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove draft goal 1' }),
    );
    expect(
      screen.getByRole('button', { name: 'Apply reviewed goals' }),
    ).toBeEnabled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Apply reviewed goals' }),
    );
    expect(
      JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!).profile.goals,
    ).toEqual([]);
    expect(screen.getByLabelText('Research opportunities')).toHaveValue(
      'priority',
    );
  });
});
describe('scoped relevance feedback', () => {
  it('stores one explicit response per notice with a bounded history', () => {
    const { result } = renderHook(() => useUserProfile());
    act(() => {
      result.current.setFeedback('a'.repeat(64), 'more');
    });
    act(() => {
      result.current.setFeedback('a'.repeat(64), 'less');
    });
    expect(result.current.feedback).toEqual([
      { key: 'a'.repeat(64), value: 'less' },
    ]);
    expect(hasPreferences(result.current.profile)).toBe(false);
    for (let i = 0; i < 105; i++)
      act(() => {
        result.current.setFeedback(i.toString(16).padStart(64, '0'), 'unsure');
      });
    expect(result.current.feedback).toHaveLength(100);
    act(() => {
      result.current.setFeedback('a'.repeat(64), null);
    });
    expect(
      result.current.feedback.some((entry) => entry.key === 'a'.repeat(64)),
    ).toBe(false);
  });
  it('syncs explicit changes and clearing from another tab', async () => {
    const { result } = renderHook(() => useUserProfile());
    const next = {
      version: 1,
      profile: { ...blankProfile(), study_level: 'doctoral' },
      feedback: [],
    };
    act(() =>
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: PROFILE_STORAGE_KEY,
          newValue: JSON.stringify(next),
          storageArea: localStorage,
        }),
      ),
    );
    await waitFor(() =>
      expect(result.current.profile.study_level).toBe('doctoral'),
    );
    act(() =>
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: PROFILE_STORAGE_KEY,
          newValue: null,
          storageArea: localStorage,
        }),
      ),
    );
    expect(hasPreferences(result.current.profile)).toBe(false);
  });
  it('uses stable source content, not a changing profile or source array order, for identity', async () => {
    const a = structuredClone(demos[0].analysis),
      copy = structuredClone(a);
    copy.deadlines.reverse();
    copy.relevance = null;
    expect(await noticeFeedbackKey(a)).toMatch(/^[a-f0-9]{64}$/);
    expect(await noticeFeedbackKey(a)).toBe(await noticeFeedbackKey(copy));
    copy.document.title_original = 'Different source';
    expect(await noticeFeedbackKey(a)).not.toBe(await noticeFeedbackKey(copy));
  });
});
