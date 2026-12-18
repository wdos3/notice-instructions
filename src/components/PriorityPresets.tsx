import { useEffect, useState } from 'react';
import { z } from 'zod';
import { userProfileSchema, type UserProfile } from '../../shared/profile';

const storageKey = 'visnotice-priority-presets-v1';
const maxNameLength = 60;
const presetsSchema = z.array(
  z.strictObject({
    name: z.string().trim().min(1).max(maxNameLength),
    profile: userProfileSchema,
  }),
);
type Preset = z.infer<typeof presetsSchema>[number];
const nameKey = (name: string) => name.trim().toLocaleLowerCase('en');

function readPresets(): { presets: Preset[]; error: string | null } {
  try {
    const presets = presetsSchema.parse(
      JSON.parse(localStorage.getItem(storageKey) ?? '[]'),
    );
    return { presets, error: null };
  } catch {
    return {
      presets: [],
      error: 'Saved priority presets could not be opened.',
    };
  }
}

export function PriorityPresets({
  profile,
  onLoad,
}: {
  profile: UserProfile;
  onLoad: (profile: UserProfile) => void;
}) {
  const [stored, setStored] = useState(readPresets);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [result, setResult] = useState<{ text: string; error?: boolean }>();
  const preset = stored.presets.find((item) => nameKey(item.name) === selected);
  const updating = stored.presets.some(
    (item) => nameKey(item.name) === nameKey(name),
  );

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null)
        setStored(readPresets());
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  const savePreset = () => {
    const presetName = name.trim();
    if (!presetName) return;
    const key = nameKey(presetName);
    // Read the latest list so saving here keeps presets added by another tab.
    const { presets } = readPresets();
    const snapshot = { name: presetName, profile };
    const existing = presets.findIndex((item) => nameKey(item.name) === key);
    if (existing === -1) presets.push(snapshot);
    else presets[existing] = snapshot;
    try {
      const saved = presetsSchema.parse(presets);
      localStorage.setItem(storageKey, JSON.stringify(saved));
      setStored({ presets: saved, error: null });
      setSelected(key);
      setName('');
      setResult({
        text: `${existing === -1 ? 'Saved' : 'Updated'} “${presetName}”.`,
      });
    } catch {
      setResult({
        text: 'The preset could not be saved on this device.',
        error: true,
      });
    }
  };

  return (
    <fieldset>
      <legend>Priority presets</legend>
      <p className="profile-help">
        Presets stay in this browser. Loading one replaces your current priority
        setup.
      </p>
      {stored.presets.length > 0 && (
        <div className="profile-preset-row">
          <label>
            Saved presets
            <select
              value={preset ? selected : ''}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">Choose a preset</option>
              {stored.presets.map((item) => (
                <option key={nameKey(item.name)} value={nameKey(item.name)}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary-button"
            type="button"
            disabled={!preset}
            onClick={() => {
              if (!preset) return;
              onLoad(preset.profile);
              setResult({ text: `Loaded “${preset.name}”.` });
            }}
          >
            Load preset
          </button>
        </div>
      )}
      <form
        className="profile-preset-row"
        onSubmit={(event) => {
          event.preventDefault();
          savePreset();
        }}
      >
        <label>
          Preset name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={maxNameLength}
          />
        </label>
        <button
          className="secondary-button"
          type="submit"
          disabled={!name.trim()}
        >
          {updating ? 'Update preset' : 'Save preset'}
        </button>
      </form>
      {stored.error && (
        <p role="alert" className="profile-error">
          {stored.error}
        </p>
      )}
      {result && (
        <p
          role={result.error ? 'alert' : 'status'}
          className={result.error ? 'profile-error' : 'profile-help'}
        >
          {result.text}
        </p>
      )}
    </fieldset>
  );
}
