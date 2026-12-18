import { useEffect, useRef, useState } from 'react';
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
type PresetEdit = { selected: string; message: string } | { error: string };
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
  const [renameName, setRenameName] = useState<string | null>(null);
  const [selected, setSelected] = useState('');
  const [result, setResult] = useState<{ text: string; error?: boolean }>();
  const nameInput = useRef<HTMLInputElement>(null);
  const preset = stored.presets.find((item) => nameKey(item.name) === selected);
  const renaming = renameName !== null && Boolean(preset);
  const formName = renaming ? renameName : name;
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

  const editPresets = (edit: (presets: Preset[]) => PresetEdit) => {
    // Read the latest list so saving here keeps presets added by another tab.
    const latest = readPresets();
    const presets = [...latest.presets];
    const change = edit(presets);
    if ('error' in change) {
      setStored(latest);
      setResult({ text: change.error, error: true });
      return false;
    }
    try {
      const saved = presetsSchema.parse(presets);
      localStorage.setItem(storageKey, JSON.stringify(saved));
      setStored({ presets: saved, error: null });
      setSelected(change.selected);
      setResult({ text: change.message });
      return true;
    } catch {
      setResult({
        text: 'The preset changes could not be saved in this browser.',
        error: true,
      });
      return false;
    }
  };

  const savePreset = () => {
    const presetName = name.trim();
    if (!presetName) return;
    const key = nameKey(presetName);
    if (
      editPresets((presets) => {
        const existing = presets.findIndex(
          (item) => nameKey(item.name) === key,
        );
        if (updating !== (existing !== -1))
          return {
            error: 'The saved presets changed. Review the list and try again.',
          };
        const snapshot = { name: presetName, profile };
        if (existing === -1) presets.push(snapshot);
        else presets[existing] = snapshot;
        return {
          selected: key,
          message: `${existing === -1 ? 'Saved' : 'Updated'} “${presetName}”.`,
        };
      })
    )
      setName('');
  };

  const editSelected = (action: 'rename' | 'overwrite' | 'remove') => {
    const newName = renameName?.trim() ?? '';
    if (action === 'rename' && !newName) return;
    if (
      editPresets((presets) => {
        const index = presets.findIndex(
          (item) => nameKey(item.name) === selected,
        );
        if (index === -1)
          return { error: 'That preset is no longer available.' };
        const current = presets[index];
        if (action === 'overwrite') {
          presets[index] = { ...current, profile };
          return { selected, message: `Updated “${current.name}”.` };
        }
        if (action === 'remove') {
          presets.splice(index, 1);
          return { selected: '', message: `Removed “${current.name}”.` };
        }
        const key = nameKey(newName);
        if (
          key !== selected &&
          presets.some((item) => nameKey(item.name) === key)
        )
          return { error: 'A preset already uses that name.' };
        presets[index] = { ...current, name: newName };
        return { selected: key, message: `Renamed to “${newName}”.` };
      })
    ) {
      setRenameName(null);
      if (action === 'remove') nameInput.current?.focus();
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
        <div className="profile-preset-picker">
          <div className="profile-preset-row">
            <label>
              Saved presets
              <select
                value={preset ? selected : ''}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setRenameName(null);
                  setResult(undefined);
                }}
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
          {preset && (
            <div className="profile-actions profile-preset-actions">
              <button
                className="text-button"
                type="button"
                onClick={() => editSelected('overwrite')}
              >
                Overwrite preset
              </button>
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setRenameName(preset.name);
                  setResult(undefined);
                  nameInput.current?.focus();
                }}
              >
                Rename preset
              </button>
              <button
                className="text-button"
                type="button"
                onClick={() => editSelected('remove')}
              >
                Remove preset
              </button>
            </div>
          )}
        </div>
      )}
      <form
        className="profile-preset-row"
        onSubmit={(event) => {
          event.preventDefault();
          if (renaming) editSelected('rename');
          else savePreset();
        }}
      >
        <label>
          {renaming ? 'New preset name' : 'Preset name'}
          <input
            ref={nameInput}
            value={formName}
            onChange={(event) => {
              if (renaming) setRenameName(event.target.value);
              else setName(event.target.value);
            }}
            maxLength={maxNameLength}
          />
        </label>
        <button
          className="secondary-button"
          type="submit"
          disabled={!formName.trim()}
        >
          {renaming ? 'Save name' : updating ? 'Update preset' : 'Save preset'}
        </button>
        {renaming && (
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setRenameName(null);
              setResult(undefined);
              nameInput.current?.focus();
            }}
          >
            Cancel rename
          </button>
        )}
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
