import { useEffect, useState } from 'react';
import {
  blankProfile,
  profileStoreSchema,
  userProfileSchema,
  type ProfileStore,
  type UserProfile,
  type RelevanceFeedback,
} from '../shared/profile';
import { relevanceItems } from '../shared/relevance';
import type { Analysis } from '../shared/schema';

export const PROFILE_STORAGE_KEY = 'visnotice-profile-v1';
function readStore(raw: string | null): {
  data: ProfileStore;
  error: string | null;
} {
  const blank: ProfileStore = {
    version: 1,
    profile: blankProfile(),
    feedback: [],
  };
  if (raw === null) return { data: blank, error: null };
  try {
    if (raw.length > 200000) throw new Error('Too large');
    return { data: profileStoreSchema.parse(JSON.parse(raw)), error: null };
  } catch {
    return {
      data: blank,
      error:
        'The saved profile could not be read. Your notices are still available. Edit or clear the profile to replace it.',
    };
  }
}
export function useUserProfile() {
  const [state, setState] = useState(() => {
    try {
      return readStore(localStorage.getItem(PROFILE_STORAGE_KEY));
    } catch {
      return {
        data: { version: 1 as const, profile: blankProfile(), feedback: [] },
        error:
          'Profile storage is unavailable. Changes will apply to this session only.',
      };
    }
  });
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (
        (event.key === PROFILE_STORAGE_KEY || event.key === null) &&
        event.storageArea === localStorage
      )
        setState(readStore(event.key === null ? null : event.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const commit = (data: ProfileStore) => {
    const parsed = profileStoreSchema.safeParse(data);
    if (!parsed.success) {
      setState((previous) => ({
        ...previous,
        error:
          'Some profile fields are invalid. Check goal names and matching words.',
      }));
      return false;
    }
    let error: string | null = null;
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(parsed.data));
    } catch {
      error =
        'The profile could not be saved on this device. Changes apply to this session only.';
    }
    setState({ data: parsed.data, error });
    return error === null;
  };
  const updateProfile = (profile: UserProfile) =>
    commit({ ...state.data, profile });
  const setFeedback = (key: string, value: RelevanceFeedback | null) => {
    const other = state.data.feedback.filter((item) => item.key !== key);
    return commit({
      ...state.data,
      feedback: (value ? [...other, { key, value }] : other).slice(-100),
    });
  };
  const clear = () => {
    let error: string | null = null;
    try {
      localStorage.removeItem(PROFILE_STORAGE_KEY);
    } catch {
      error =
        'The saved profile could not be cleared. It is cleared for this session only.';
    }
    setState({
      data: { version: 1, profile: blankProfile(), feedback: [] },
      error,
    });
  };
  return {
    profile: state.data.profile,
    feedback: state.data.feedback,
    error: state.error,
    updateProfile,
    save: () => commit(state.data),
    setFeedback,
    clear,
  };
}

export async function noticeFeedbackKey(analysis: Analysis): Promise<string> {
  const quotes = [...relevanceItems(analysis).values()].flatMap((item) =>
    'source_quotes' in item ? item.source_quotes : [item.source_quote],
  );
  const text = JSON.stringify([
    analysis.document.title_original ?? analysis.document.title_english,
    [...new Set(quotes.map((quote) => quote.trim()))].sort(),
  ]);
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
export function useNoticeFeedbackKey(analysis: Analysis, enabled: boolean) {
  const [state, setState] = useState<{
    analysis: Analysis;
    key: string | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void noticeFeedbackKey(analysis)
      .then((key) => {
        if (active) setState({ analysis, key, error: null });
      })
      .catch(() => {
        if (active)
          setState({
            analysis,
            key: null,
            error:
              'Feedback is unavailable in this browser. Preferences can still be edited in Settings.',
          });
      });
    return () => {
      active = false;
    };
  }, [analysis, enabled]);
  return state?.analysis === analysis ? state : { key: null, error: null };
}
export function applicableDrafts(profile: UserProfile): boolean {
  if (!profile.drafts) return false;
  const goals = profile.drafts.suggestions.map(
    ({ source_text: _, ...goal }) => ({
      ...goal,
      keywords: goal.keywords.map((word) => word.trim()).filter(Boolean),
    }),
  );
  return userProfileSchema.safeParse({ ...profile, goals }).success;
}
