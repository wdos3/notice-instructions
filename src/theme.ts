import { useEffect, useState, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
export type FontSize = 'standard' | 'large' | 'extra-large';

export const fontSizeOptions: Array<{
  value: FontSize;
  label: string;
  pixels: number;
}> = [
  { value: 'standard', label: 'Standard', pixels: 16 },
  { value: 'large', label: 'Large', pixels: 18 },
  { value: 'extra-large', label: 'Extra large', pixels: 20 },
];

type AppearanceChoice = { theme: Theme | null; fontSize: FontSize };

function readChoice(): AppearanceChoice {
  try {
    const theme = localStorage.getItem('visnotice-theme');
    const fontSize = localStorage.getItem('visnotice-font-size');
    return {
      theme: theme === 'light' || theme === 'dark' ? theme : null,
      fontSize:
        fontSize === 'large' || fontSize === 'extra-large'
          ? fontSize
          : 'standard',
    };
  } catch {
    // Blocked preference storage must not prevent changing this session.
    return { theme: null, fontSize: 'standard' };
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
  }, [theme]);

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
      localStorage.setItem('visnotice-font-size', choice.fontSize);
      return true;
    } catch {
      return false;
    }
  };

  return { theme, setTheme, fontSize: choice.fontSize, setFontSize, save };
}
