import { useEffect, useRef } from 'react';
import { ArrowLeft, Moon, Sun, Type } from 'lucide-react';
import { fontSizeOptions, type FontSize, type Theme } from '../theme';
import './Settings.css';

type SettingsProps = {
  theme: Theme;
  fontSize: FontSize;
  onThemeChange: (theme: Theme) => void;
  onFontSizeChange: (fontSize: FontSize) => void;
  onBack: () => void;
};

export function Settings({
  theme,
  fontSize,
  onThemeChange,
  onFontSizeChange,
  onBack,
}: SettingsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section className="settings-page" aria-labelledby="settings-heading">
      <button className="text-button" type="button" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> Back
      </button>
      <h1 id="settings-heading" ref={heading} tabIndex={-1}>
        Settings
      </h1>
      <fieldset className="settings-section">
        <legend>Theme</legend>
        <div className="settings-options">
          {(['light', 'dark'] as const).map((value) => {
            const Icon = value === 'light' ? Sun : Moon;
            return (
              <label className="settings-option" key={value}>
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  checked={theme === value}
                  onChange={() => onThemeChange(value)}
                />
                <Icon size={22} aria-hidden="true" />
                <span>{value === 'light' ? 'Light' : 'Dark'}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <fieldset className="settings-section">
        <legend>Font size</legend>
        <div className="settings-options settings-font-options">
          {fontSizeOptions.map((option) => (
            <label className="settings-option" key={option.value}>
              <input
                type="radio"
                name="font-size"
                value={option.value}
                checked={fontSize === option.value}
                onChange={() => onFontSizeChange(option.value)}
              />
              <Type size={22} aria-hidden="true" />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="settings-preview">
        Your notices will use this theme and text size.
      </p>
    </section>
  );
}
