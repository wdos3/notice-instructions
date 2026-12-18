import { useEffect, useRef, useState } from 'react';
import {
  categories,
  studyLevels,
  goalSchema,
  type UserProfile,
  type Category,
  type Goal,
} from '../../shared/profile';
import { interpretPreferences } from '../api';
import { applicableDrafts } from '../profile';
import { PriorityPresets } from './PriorityPresets';

const preferenceOptions = [
  { value: 'unset', label: 'Not set' },
  { value: 'priority', label: 'Current priority' },
  { value: 'interested', label: 'Interested' },
  { value: 'avoid', label: 'Usually irrelevant' },
] as const;
export function ProfileSettings({
  profile,
  onChange,
  onClear,
  error,
  interpretAvailable,
}: {
  profile: UserProfile;
  onChange: (profile: UserProfile) => void;
  onClear: () => void;
  error: string | null;
  interpretAvailable: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const version = useRef(0);
  const latest = useRef(profile);
  useEffect(() => {
    latest.current = profile;
  }, [profile]);
  useEffect(
    () => () => {
      version.current++;
      controller.current?.abort();
    },
    [],
  );
  const cancel = () => {
    version.current++;
    controller.current?.abort();
    controller.current = null;
    setPending(false);
  };
  const interpret = async () => {
    cancel();
    const current = version.current;
    const active = new AbortController();
    controller.current = active;
    setPending(true);
    setRequestError(null);
    try {
      const drafts = await interpretPreferences(profile.notes, active.signal);
      if (
        current === version.current &&
        !active.signal.aborted &&
        latest.current.notes === profile.notes &&
        latest.current.drafts === profile.drafts
      )
        onChange({ ...latest.current, drafts });
    } catch (failure) {
      if (!active.signal.aborted && current === version.current)
        setRequestError(
          failure instanceof Error
            ? failure.message
            : 'Preferences could not be interpreted.',
        );
    } finally {
      if (current === version.current) setPending(false);
    }
  };
  const editDraft = (index: number, patch: Partial<Goal>) => {
    cancel();
    if (!profile.drafts) return;
    onChange({
      ...profile,
      drafts: {
        ...profile.drafts,
        suggestions: profile.drafts.suggestions.map((goal, i) =>
          i === index ? { ...goal, ...patch } : goal,
        ),
      },
    });
  };
  const editGoals = () =>
    onChange({
      ...profile,
      drafts: {
        suggestions: profile.goals.map((goal) => ({
          ...goal,
          source_text: 'Previously applied goal',
        })),
        unresolved: profile.unresolved,
      },
    });
  const addGoal = () => {
    cancel();
    const drafts = profile.drafts ?? {
      suggestions: profile.goals.map((goal) => ({
        ...goal,
        source_text: 'Previously applied goal',
      })),
      unresolved: profile.unresolved,
    };
    if (drafts.suggestions.length >= 8) return;
    onChange({
      ...profile,
      drafts: {
        ...drafts,
        suggestions: [
          ...drafts.suggestions,
          {
            label: 'New goal',
            category: null,
            preference: 'interested',
            keywords: [],
            requires_funding: false,
            source_text: 'Added manually',
          },
        ],
      },
    });
  };
  return (
    <div className="profile-editor">
      <p>
        Optional. Nothing is assumed from an empty field. Your profile is saved
        on this device.
      </p>
      <PriorityPresets
        profile={profile}
        onLoad={(savedProfile) => {
          cancel();
          setRequestError(null);
          onChange(savedProfile);
        }}
      />
      <details className="profile-help">
        <summary>How your choices affect ranking</summary>
        <p>
          The category shown on each overview uses your setting for that
          category. Current priority makes it Important, Interested makes it
          Potentially important, and Usually irrelevant makes it Can be skipped.
        </p>
        <p>
          An optional opportunity can be skipped if the notice explicitly limits
          participation to study levels other than yours.
        </p>
        <p>
          Not set leaves room for your more specific preferences. Reading
          warnings and expiry are shown separately.
        </p>
      </details>
      {error && (
        <p role="alert" className="profile-error">
          {error}
        </p>
      )}
      <fieldset>
        <legend>What would help you this semester?</legend>
        <div className="profile-categories">
          {categories.map((category) => (
            <label key={category.id}>
              {category.label}
              <select
                aria-label={category.label}
                value={profile.categories[category.id]}
                onChange={(event) => {
                  cancel();
                  onChange({
                    ...profile,
                    categories: {
                      ...profile.categories,
                      [category.id]: event.target.value,
                    },
                  });
                }}
              >
                {preferenceOptions.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Current study level (optional)
        <select
          value={profile.study_level ?? ''}
          onChange={(event) => {
            cancel();
            onChange({
              ...profile,
              study_level: event.target.value
                ? (event.target.value as NonNullable<
                    UserProfile['study_level']
                  >)
                : null,
            });
          }}
        >
          <option value="">Not set</option>
          {studyLevels.map((level) => (
            <option value={level.id} key={level.id}>
              {level.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Anything else we should consider?
        <textarea
          rows={4}
          maxLength={2000}
          value={profile.notes}
          placeholder="I’m looking for paid AI research. I’m considering graduate school, but sports events are usually irrelevant."
          onChange={(event) => {
            cancel();
            onChange({ ...profile, notes: event.target.value });
          }}
        />
      </label>
      <p className="profile-help">
        Notes alone do not change classifications. Interpret text sends this
        note to OpenAI for editable suggestions. Only applied goals are used.
      </p>
      <div className="profile-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={!interpretAvailable || !profile.notes.trim() || pending}
          onClick={() => void interpret()}
        >
          {pending ? 'Interpreting…' : 'Interpret text'}
        </button>
        <button
          type="button"
          className="text-button"
          onClick={addGoal}
          disabled={
            (profile.drafts?.suggestions.length ?? profile.goals.length) >= 8
          }
        >
          Add a goal manually
        </button>
        {pending && (
          <button className="text-button" type="button" onClick={cancel}>
            Cancel interpretation
          </button>
        )}
      </div>
      {!interpretAvailable && (
        <p className="profile-help">
          Text interpretation is unavailable. Categories and manual goals still
          work.
        </p>
      )}
      {requestError && (
        <p role="alert" className="profile-error">
          {requestError}
        </p>
      )}
      {profile.drafts && (
        <fieldset className="profile-drafts">
          <legend>Review suggestions · Not applied</legend>
          {!profile.drafts.suggestions.length && (
            <p>
              No goals in this draft. Applying will remove your previously
              applied goals.
            </p>
          )}
          {profile.drafts.suggestions.map((goal, index) => (
            <fieldset className="profile-goal" key={index}>
              <legend>Goal {index + 1}</legend>
              <label>
                Goal name
                <input
                  value={goal.label}
                  maxLength={160}
                  onChange={(event) =>
                    editDraft(index, { label: event.target.value })
                  }
                />
              </label>
              <label>
                Category
                <select
                  value={goal.category ?? ''}
                  onChange={(event) =>
                    editDraft(index, {
                      category: event.target.value
                        ? (event.target.value as Category)
                        : null,
                    })
                  }
                >
                  <option value="">Choose a category or use keywords</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Preference
                <select
                  value={goal.preference}
                  onChange={(event) =>
                    editDraft(index, {
                      preference: event.target.value as Goal['preference'],
                    })
                  }
                >
                  {preferenceOptions
                    .filter((option) => option.value !== 'unset')
                    .map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Matching words · All must appear
                <input
                  value={goal.keywords.join(',')}
                  maxLength={365}
                  placeholder="AI, robotics"
                  onChange={(event) =>
                    editDraft(index, {
                      keywords: event.target.value
                        ? event.target.value.split(',')
                        : [],
                    })
                  }
                />
              </label>
              <p className="profile-help">
                Up to six words or phrases, separated by commas; at most 60
                characters each.
              </p>
              <label className="profile-check">
                <input
                  type="checkbox"
                  checked={goal.requires_funding}
                  onChange={(event) =>
                    editDraft(index, { requires_funding: event.target.checked })
                  }
                />
                Requires source-stated funding or pay
              </label>
              <p className="profile-help">From: {goal.source_text}</p>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  cancel();
                  onChange({
                    ...profile,
                    drafts: {
                      ...profile.drafts!,
                      suggestions: profile.drafts!.suggestions.filter(
                        (_, i) => i !== index,
                      ),
                    },
                  });
                }}
              >
                Remove draft goal {index + 1}
              </button>
            </fieldset>
          ))}
          {!!profile.drafts.unresolved.length && (
            <div>
              <p>Not automatically represented:</p>
              <ul>
                {profile.drafts.unresolved.map((note, index) => (
                  <li key={index}>
                    {note}{' '}
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => {
                        cancel();
                        onChange({
                          ...profile,
                          drafts: {
                            ...profile.drafts!,
                            unresolved: profile.drafts!.unresolved.filter(
                              (_, i) => i !== index,
                            ),
                          },
                        });
                      }}
                    >
                      Remove unapplied condition {index + 1}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="profile-help">
            Applying replaces your previously applied goals. Category choices
            and study level stay as set above.
          </p>
          <div className="profile-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={!applicableDrafts(profile) || pending}
              onClick={() => {
                const goals = profile.drafts!.suggestions.map(
                  ({ source_text: _, ...goal }) =>
                    goalSchema.parse({
                      ...goal,
                      keywords: goal.keywords
                        .map((word) => word.trim())
                        .filter(Boolean),
                    }),
                );
                onChange({
                  ...profile,
                  goals,
                  unresolved: profile.drafts!.unresolved,
                  drafts: null,
                });
              }}
            >
              Apply reviewed goals
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                cancel();
                onChange({ ...profile, drafts: null });
              }}
            >
              Discard suggestions
            </button>
          </div>
        </fieldset>
      )}
      {!!profile.goals.length && (
        <div className="profile-applied">
          <h3>Applied goals</h3>
          <ul>
            {profile.goals.map((goal, index) => (
              <li key={index}>
                {goal.label}
                <span className="profile-help">
                  {' '}
                  ·{' '}
                  {goal.preference === 'priority'
                    ? 'Current priority'
                    : goal.preference === 'avoid'
                      ? 'Usually irrelevant'
                      : 'Interested'}
                  {goal.keywords.length
                    ? ` · Match all: ${goal.keywords.join(', ')}`
                    : ''}
                  {goal.requires_funding ? ' · Funding or pay required' : ''}
                </span>
              </li>
            ))}
          </ul>
          <button
            className="text-button"
            type="button"
            onClick={() => {
              cancel();
              editGoals();
            }}
          >
            Edit applied goals
          </button>
        </div>
      )}
      {!!profile.unresolved.length && (
        <div className="profile-help">
          <p>Not used for classification:</p>
          <ul>
            {profile.unresolved.map((note, index) => (
              <li key={index}>
                {note}{' '}
                <button
                  className="text-button"
                  type="button"
                  onClick={() => {
                    cancel();
                    onChange({
                      ...profile,
                      unresolved: profile.unresolved.filter(
                        (_, i) => i !== index,
                      ),
                    });
                  }}
                >
                  Remove unmatched preference {index + 1}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        className="text-button"
        type="button"
        onClick={() => {
          cancel();
          setRequestError(null);
          onClear();
        }}
      >
        Clear profile and relevance feedback
      </button>
    </div>
  );
}
