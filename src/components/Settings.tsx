import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Moon, Save, Sun, Type } from 'lucide-react';
import {
  accentOptions,
  fontSizeOptions,
  type Accent,
  type FontSize,
  type Theme,
} from '../theme';
import './Settings.css';
import { ProfileSettings } from './ProfileSettings';
import { hasPreferences, type UserProfile } from '../../shared/profile';

type SettingsProps = {
  theme: Theme;
  accent: Accent;
  fontSize: FontSize;
  onThemeChange: (theme: Theme) => void;
  onAccentChange: (accent: Accent) => void;
  onFontSizeChange: (fontSize: FontSize) => void;
  onBack: () => void;
  onSave: () => boolean;
  profile?: UserProfile;
  onProfileChange?: (profile: UserProfile) => void;
  onClearProfile?: () => void;
  profileError?: string | null;
  interpretAvailable?: boolean;
  openProfile?: boolean;
};

export function Settings({
  theme,
  accent,
  fontSize,
  onThemeChange,
  onAccentChange,
  onFontSizeChange,
  onBack,
  onSave,
  profile,
  onProfileChange,
  onClearProfile,
  profileError = null,
  interpretAvailable = false,
  openProfile = false,
}: SettingsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [profileOpen, setProfileOpen] = useState(openProfile);
  const [saveResult, setSaveResult] = useState<{
    snapshot: string;
    saved: boolean;
  } | null>(null);
  const snapshot = JSON.stringify([theme, accent, fontSize, profile]);
  const currentSave = saveResult?.snapshot === snapshot ? saveResult : null;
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
      <div className="settings-save">
        <button
          className="primary-button"
          type="button"
          onClick={() => setSaveResult({ snapshot, saved: onSave() })}
        >
          {currentSave?.saved ? (
            <Check size={19} aria-hidden="true" />
          ) : (
            <Save size={19} aria-hidden="true" />
          )}
          Save settings
        </button>
        <p className="profile-help">
          Changes also save automatically on this device.
        </p>
        {currentSave && (
          <p role={currentSave.saved ? 'status' : 'alert'}>
            {currentSave.saved
              ? 'Settings saved on this device.'
              : 'Some settings could not be saved on this device. They still apply to this session.'}
            {currentSave.saved && profile?.drafts
              ? ' Goal suggestions remain drafts until you apply them.'
              : ''}
          </p>
        )}
      </div>
      {profile && onProfileChange && onClearProfile && (
        <details
          className="settings-profile"
          open={profileOpen}
          onToggle={(event) => setProfileOpen(event.currentTarget.open)}
        >
          <summary>
            Your priorities{' '}
            <span>{hasPreferences(profile) ? 'Set' : 'Not set'}</span>
          </summary>
          <ProfileSettings
            profile={profile}
            onChange={onProfileChange}
            onClear={onClearProfile}
            error={profileError}
            interpretAvailable={interpretAvailable}
          />
        </details>
      )}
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
        <legend>Website color</legend>
        <div className="settings-options settings-color-options">
          {accentOptions.map(({ value, label }) => (
            <label className="settings-option" key={value}>
              <input
                type="radio"
                name="website-color"
                value={value}
                checked={accent === value}
                onChange={() => onAccentChange(value)}
              />
              <span
                className="settings-color-swatch"
                data-color={value}
                aria-hidden="true"
              />
              <span>{label}</span>
            </label>
          ))}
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
    </section>
  );
}
