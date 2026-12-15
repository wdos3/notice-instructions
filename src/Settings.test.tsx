// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Settings } from './components/Settings';
import { useAppearance } from './theme';
import { PROFILE_STORAGE_KEY, useUserProfile } from './profile';

let dark = false;
const listeners = new Set<() => void>();

function AppearanceSettings() {
  const appearance = useAppearance();
  const personal = useUserProfile();
  return (
    <Settings
      profile={personal.profile}
      onProfileChange={personal.updateProfile}
      onClearProfile={personal.clear}
      profileError={personal.error}
      onSave={() => {
        const profileSaved = personal.save();
        const appearanceSaved = appearance.save();
        return profileSaved && appearanceSaved;
      }}
      theme={appearance.theme}
      accent={appearance.accent}
      fontSize={appearance.fontSize}
      onThemeChange={appearance.setTheme}
      onAccentChange={appearance.setAccent}
      onFontSizeChange={appearance.setFontSize}
      onBack={() => undefined}
    />
  );
}

function changeSystemTheme(value: boolean) {
  act(() => {
    dark = value;
    for (const listener of listeners) listener();
  });
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.accent;
  document.documentElement.style.removeProperty('font-size');
  dark = false;
  listeners.clear();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return dark;
    },
    addEventListener: (_event: string, callback: () => void) =>
      listeners.add(callback),
    removeEventListener: (_event: string, callback: () => void) =>
      listeners.delete(callback),
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.accent;
  document.documentElement.style.removeProperty('font-size');
});

describe('appearance settings', () => {
  it('saves all settings explicitly and clears confirmation after the next edit', () => {
    const view = render(<AppearanceSettings />);
    fireEvent.click(screen.getByText(/Your priorities/));
    fireEvent.change(screen.getByLabelText('Sports'), {
      target: { value: 'interested' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Large$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Settings saved on this device.',
    );
    expect(
      JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!).profile.categories
        .sports,
    ).toBe('interested');
    expect(localStorage.getItem('visnotice-theme')).toBe('dark');
    expect(localStorage.getItem('visnotice-accent')).toBe('blue');
    expect(localStorage.getItem('visnotice-font-size')).toBe('large');
    fireEvent.click(screen.getByRole('radio', { name: 'Purple' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Extra large' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    view.unmount();
    render(<AppearanceSettings />);
    expect(screen.getByRole('radio', { name: 'Purple' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-accent', 'purple');
    expect(screen.getByRole('radio', { name: 'Extra large' })).toBeChecked();
    expect(screen.getByLabelText('Sports')).toHaveValue('interested');
  });
  it.each(['profile', 'appearance'])(
    'does not claim success when %s cannot be persisted, and can retry',
    (failure) => {
      render(<AppearanceSettings />);
      const original = Storage.prototype.setItem;
      const store = vi
        .spyOn(Storage.prototype, 'setItem')
        .mockImplementation(function (this: Storage, key, value) {
          if ((key === PROFILE_STORAGE_KEY) === (failure === 'profile'))
            throw new Error('blocked');
          original.call(this, key, value);
        });
      fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(
        screen.getByText(/Some settings could not be saved/),
      ).toBeVisible();
      store.mockRestore();
      fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
      expect(screen.getByRole('status')).toHaveTextContent(
        'Settings saved on this device.',
      );
    },
  );
  it('saves suggestions as drafts without applying goals or calling the API', () => {
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByText(/Your priorities/));
    fireEvent.click(
      screen.getByRole('button', { name: 'Add a goal manually' }),
    );
    fireEvent.change(screen.getByLabelText('Category', { exact: true }), {
      target: { value: 'sports' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    const profile = JSON.parse(
      localStorage.getItem(PROFILE_STORAGE_KEY)!,
    ).profile;
    expect(profile.goals).toEqual([]);
    expect(profile.drafts.suggestions[0].category).toBe('sports');
    expect(screen.getByRole('status')).toHaveTextContent(
      'remain drafts until you apply them',
    );
  });
  it('keeps following the system when saving without an explicit theme choice', () => {
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(localStorage.getItem('visnotice-theme')).toBeNull();
    changeSystemTheme(true);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
  it('follows the system until the user chooses a theme', () => {
    dark = true;
    render(<AppearanceSettings />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    changeSystemTheme(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(localStorage.getItem('visnotice-theme')).toBeNull();
  });

  it('persists an explicit theme through system changes and remounting', () => {
    const first = render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('visnotice-theme')).toBe('dark');
    changeSystemTheme(true);
    changeSystemTheme(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    first.unmount();
    render(<AppearanceSettings />);
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(localStorage.getItem('visnotice-theme')).toBe('light');
  });

  it('applies and persists all font sizes without resetting the chosen theme', () => {
    localStorage.setItem('visnotice-theme', 'dark');
    const first = render(<AppearanceSettings />);
    expect(document.documentElement.style.fontSize).toBe('16px');
    fireEvent.click(screen.getByRole('radio', { name: 'Large' }));
    expect(document.documentElement.style.fontSize).toBe('18px');
    fireEvent.click(screen.getByRole('radio', { name: 'Extra large' }));
    expect(document.documentElement.style.fontSize).toBe('20px');
    expect(localStorage.getItem('visnotice-font-size')).toBe('extra-large');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    first.unmount();
    render(<AppearanceSettings />);
    expect(screen.getByRole('radio', { name: 'Extra large' })).toBeChecked();
    expect(document.documentElement.style.fontSize).toBe('20px');
    fireEvent.click(screen.getByRole('radio', { name: 'Standard' }));
    expect(document.documentElement.style.fontSize).toBe('16px');
  });

  it('ignores invalid saved values and retains a valid older theme preference', () => {
    localStorage.setItem('visnotice-theme', 'invalid');
    localStorage.setItem('visnotice-accent', 'invalid');
    localStorage.setItem('visnotice-font-size', '50000');
    dark = true;
    const first = render(<AppearanceSettings />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('radio', { name: 'Green' })).toBeChecked();
    expect(document.documentElement.style.fontSize).toBe('16px');
    first.unmount();
    localStorage.setItem('visnotice-theme', 'light');
    render(<AppearanceSettings />);
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  it('allows appearance changes when preference storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Slate' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Large' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement).toHaveAttribute('data-accent', 'slate');
    expect(document.documentElement.style.fontSize).toBe('18px');
  });
});
