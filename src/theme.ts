import { useEffect, useState, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
export type FontSize = 'standard' | 'large' | 'extra-large';

export const accentOptions = [
  { value: 'green', label: 'Green' },
  { value: 'blue', label: 'Blue' },
  { value: 'purple', label: 'Purple' },
  { value: 'slate', label: 'Slate' },
] as const;

export type Accent = (typeof accentOptions)[number]['value'];

export const fontSizeOptions: Array<{
  value: FontSize;
  label: string;
  pixels: number;
}> = [
  { value: 'standard', label: 'Standard', pixels: 16 },
  { value: 'large', label: 'Large', pixels: 18 },
  { value: 'extra-large', label: 'Extra large', pixels: 20 },
];

const ACCENT_STORAGE_KEY = 'visnotice-accent';

type AppearanceChoice = {
  theme: Theme | null;
  accent: Accent;
  fontSize: FontSize;
};

function readChoice(): AppearanceChoice {
  try {
    const theme = localStorage.getItem('visnotice-theme');
    const accent = localStorage.getItem(ACCENT_STORAGE_KEY);
    const fontSize = localStorage.getItem('visnotice-font-size');
    return {
      theme: theme === 'light' || theme === 'dark' ? theme : null,
      accent:
        accentOptions.find(({ value }) => value === accent)?.value ?? 'green',
      fontSize:
        fontSize === 'large' || fontSize === 'extra-large'
          ? fontSize
          : 'standard',
    };
  } catch {
    // Blocked preference storage must not prevent changing this session.
    return { theme: null, accent: 'green', fontSize: 'standard' };
  }
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

function subscribeToSystemTheme(onChange: () => void): () => void {
  const query = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (!query) return () => undefined;
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useAppearance() {
  const [choice, setChoice] = useState<AppearanceChoice>(readChoice);
  const prefersDark = useSyncExternalStore(
    subscribeToSystemTheme,
    systemPrefersDark,
    () => false,
  );
  const theme = choice.theme ?? (prefersDark ? 'dark' : 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.accent = choice.accent;
  }, [theme, choice.accent]);

  useEffect(() => {
    const option = fontSizeOptions.find(
      (option) => option.value === choice.fontSize,
    )!;
    document.documentElement.style.fontSize = `${option.pixels}px`;
  }, [choice.fontSize]);

  const setTheme = (theme: Theme) => {
    setChoice((previous) => ({ ...previous, theme }));
    try {
      localStorage.setItem('visnotice-theme', theme);
    } catch {
      // A blocked preference store must not prevent changing the current theme.
    }
  };

  const setAccent = (accent: Accent) => {
    setChoice((previous) => ({ ...previous, accent }));
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, accent);
    } catch {
      // The selected color still applies when local storage is unavailable.
    }
  };

  const setFontSize = (fontSize: FontSize) => {
    setChoice((previous) => ({ ...previous, fontSize }));
    try {
      localStorage.setItem('visnotice-font-size', fontSize);
    } catch {
      // Font size remains usable when local storage is unavailable.
    }
  };

  const save = () => {
    try {
      if (choice.theme === null) localStorage.removeItem('visnotice-theme');
      else localStorage.setItem('visnotice-theme', choice.theme);
      localStorage.setItem(ACCENT_STORAGE_KEY, choice.accent);
      localStorage.setItem('visnotice-font-size', choice.fontSize);
      return true;
    } catch {
      return false;
    }
  };

  return {
    theme,
    setTheme,
    accent: choice.accent,
    setAccent,
    fontSize: choice.fontSize,
    setFontSize,
    save,
  };
}
