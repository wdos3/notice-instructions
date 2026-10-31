import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Moon, Sun, Type } from 'lucide-react';
import { fontSizeOptions, type FontSize, type Theme } from '../theme';
import './Settings.css';
import { ProfileSettings } from './ProfileSettings';
import { hasPreferences, type UserProfile } from '../../shared/profile';

type SettingsProps = {
  theme: Theme;
  fontSize: FontSize;
  onThemeChange: (theme: Theme) => void;
  onFontSizeChange: (fontSize: FontSize) => void;
  onBack: () => void;
  profile?: UserProfile;
  onProfileChange?: (profile: UserProfile) => void;
  onClearProfile?: () => void;
  profileError?: string | null;
  interpretAvailable?: boolean;
  openProfile?: boolean;
};

export function Settings({
  theme,
  fontSize,
  onThemeChange,
  onFontSizeChange,
  onBack,
  profile,
  onProfileChange,
  onClearProfile,
  profileError = null,
  interpretAvailable = false,
  openProfile = false,
}: SettingsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [profileOpen, setProfileOpen] = useState(openProfile);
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
