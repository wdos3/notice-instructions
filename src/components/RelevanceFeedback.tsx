import { useState } from 'react';
import {
  categories,
  type Category,
  type RelevanceFeedback as Feedback,
} from '../../shared/profile';
export function RelevanceFeedback({
  value,
  onChange,
  onSimilar,
  onSettings,
  topics,
  disabled,
  error,
}: {
  value: Feedback | undefined;
  onChange: (value: Feedback | null) => void;
  onSimilar: (category: Category, preference: 'priority' | 'avoid') => void;
  onSettings: () => void;
  topics: Category[];
  disabled: boolean;
  error: string | null;
}) {
  const [similar, setSimilar] = useState(false);
  const [category, setCategory] = useState<Category | ''>('');
  return (
    <section
      className="relevance-feedback"
      aria-label="Personal relevance feedback"
    >
      <p>How relevant is this notice to you?</p>
      <div className="feedback-buttons">
        {(
          [
            { value: 'more', label: 'More relevant' },
            { value: 'less', label: 'Less relevant' },
            { value: 'unsure', label: 'Not sure' },
          ] as const
        ).map((option) => (
          <button
            className="secondary-button"
            type="button"
            aria-pressed={value === option.value}
            disabled={disabled}
            key={option.value}
            onClick={() => {
              setSimilar(false);
              onChange(option.value);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      {error && <p role="status">{error}</p>}
      {value && (
        <>
          <p className="profile-help">Feedback applies to this notice only.</p>
          <div className="profile-actions">
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setSimilar(false);
                onChange(null);
              }}
            >
              Clear notice feedback
            </button>
            {value !== 'unsure' && topics.length > 0 && (
              <button
                type="button"
                className="text-button"
                onClick={() => setSimilar((previous) => !previous)}
              >
                Update similar notices
              </button>
            )}
          </div>
        </>
      )}
      {similar && value && value !== 'unsure' && (
        <fieldset>
          <legend>Choose a category to update</legend>
          <select
            aria-label="Category for similar notices"
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as Category | '')
            }
          >
            <option value="">Choose a category</option>
            {topics.map((id) => (
              <option value={id} key={id}>
                {categories.find((item) => item.id === id)!.label}
              </option>
            ))}
          </select>
          <p className="profile-help">
            {value === 'more'
              ? 'Mark this category as a current priority.'
              : 'Mark this category as usually irrelevant. Stated obligations and uncertain readings remain protected.'}
          </p>
          <button
            className="secondary-button"
            type="button"
            disabled={!category || !topics.includes(category)}
            onClick={() => {
              if (category && topics.includes(category)) {
                onSimilar(category, value === 'more' ? 'priority' : 'avoid');
                setSimilar(false);
              }
            }}
          >
            Apply category preference
          </button>
        </fieldset>
      )}
      <button className="text-button" type="button" onClick={onSettings}>
        Edit priorities in Settings
      </button>
    </section>
  );
}
