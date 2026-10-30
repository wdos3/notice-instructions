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

let dark = false;
const listeners = new Set<() => void>();

function AppearanceSettings() {
  const appearance = useAppearance();
  return (
    <Settings
      theme={appearance.theme}
      fontSize={appearance.fontSize}
      onThemeChange={appearance.setTheme}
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
  document.documentElement.style.removeProperty('font-size');
});

describe('appearance settings', () => {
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
    localStorage.setItem('visnotice-font-size', '50000');
    dark = true;
    const first = render(<AppearanceSettings />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement.style.fontSize).toBe('16px');
    first.unmount();
    localStorage.setItem('visnotice-theme', 'light');
    render(<AppearanceSettings />);
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  });

  it('allows both appearance changes when preference storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Large' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement.style.fontSize).toBe('18px');
  });
});
