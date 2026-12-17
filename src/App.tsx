import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCheck,
  ChevronLeft,
  CircleAlert,
  LoaderCircle,
  Route,
  Settings as SettingsIcon,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  type AnalysisResult,
  type ComparisonResult,
  type DemoSummary,
  type PublicConfig,
} from '../shared/schema';
import { loadConfig, loadDemo, loadDemos } from './api';
import { InstructionResult } from './components/Instructions';
import { Settings } from './components/Settings';
import { useAppearance } from './theme';
import { useUserProfile } from './profile';
import type { Category } from '../shared/profile';
import { NoticeInbox } from './components/NoticeInbox';
import type { OpenInboxNotice } from './useNoticeInbox';
import { assessPosterGroup } from './posterPriority';
import type { OverviewSection } from '../shared/overview';
import { SavedInstructions } from './components/SavedInstructions';
import {
  saveInstruction,
  updateSavedProgress,
  type SavedInstruction,
} from './savedInstructions';
import { prepareExampleForSaving } from './saveSourceImage';

type Selection = { file: File; url: string };
type PendingRequest = 'demo' | null;
type RestoredImage = { image: Blob; imageName: string; url: string };

function describeError(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.';
}

function ErrorNotice({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss?: () => void;
}) {
  return (
    <div className="error-notice" role="alert">
      <CircleAlert size={22} aria-hidden="true" />
      <p>{message}</p>
      {onDismiss && (
        <button
          className="icon-button"
          type="button"
          aria-label="Dismiss error"
          onClick={onDismiss}
        >
          <X size={18} />
        </button>
      )}
    </div>
  );
}

export default function App() {
  const appearance = useAppearance();
  const personal = useUserProfile();
  const prioritiesSet =
    personal.profile.goals.length > 0 ||
    Object.values(personal.profile.categories).some(
      (value) => value !== 'unset',
    );
  const [openProfile, setOpenProfile] = useState(false);
  const editProfile = () => {
    setOpenProfile(true);
    setSettingsVisible(true);
  };
  const updateSimilar = (
    category: Category,
    preference: 'priority' | 'avoid',
  ) => {
    personal.updateProfile({
      ...personal.profile,
      categories: { ...personal.profile.categories, [category]: preference },
    });
  };
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [demos, setDemos] = useState<DemoSummary[]>([]);
  const [configAttempt, setConfigAttempt] = useState(0);
  const [configError, setConfigError] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingRequest>(null);
  const [error, setError] = useState<string | null>(null);
  const [libraryVisible, setLibraryVisible] = useState(false);
  const [savedInstructionId, setSavedInstructionId] = useState<string | null>(
    null,
  );
  const [restoredImage, setRestoredImage] = useState<RestoredImage | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeInbox, setActiveInbox] = useState<Pick<
    OpenInboxNotice,
    'id' | 'posterCopies'
  > | null>(null);
  const activeInboxId = activeInbox?.id;
  const posterPriority =
    activeInbox &&
    assessPosterGroup(
      activeInbox.posterCopies,
      personal.profile,
      personal.feedback,
      new Date(),
    );
  const [initialSection, setInitialSection] = useState<
    OverviewSection | undefined
  >();
  const [inboxProgress, setInboxProgress] = useState<Record<string, string[]>>(
    {},
  );
  const [inboxSavedIds, setInboxSavedIds] = useState<Record<string, string>>(
    {},
  );
  const [checkedDocumentIds, setCheckedDocumentIds] = useState<string[]>([]);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [offlineInstallFailed, setOfflineInstallFailed] = useState(false);
  const progressWrites = useRef<Promise<unknown>>(Promise.resolve());
  const settingsButton = useRef<HTMLButtonElement>(null);
  const restoreSettingsFocus = useRef(false);
  const resultRegion = useRef<HTMLDivElement>(null);
  const requestController = useRef<AbortController | null>(null);
  const requestVersion = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    // Optional examples must not hold up the upload configuration.
    void loadConfig(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setConfig(value);
      },
      (error) => {
        if (!controller.signal.aborted)
          setConfigError(
            `We couldn’t load the application settings. ${describeError(error)}`,
          );
      },
    );
    void loadDemos(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setDemos(value);
      },
      () => {
        if (!controller.signal.aborted)
          setDemoError('The examples are unavailable right now.');
      },
    );
    return () => controller.abort();
  }, [configAttempt]);

  useEffect(
    () => () => {
      if (selection) URL.revokeObjectURL(selection.url);
    },
    [selection],
  );
  useEffect(() => () => requestController.current?.abort(), []);
  useEffect(() => {
    const online = () => {
      setOffline(false);
      setConfigError(null);
      setConfigAttempt((value) => value + 1);
    };
    const disconnected = () => setOffline(true);
    window.addEventListener('online', online);
    window.addEventListener('offline', disconnected);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', disconnected);
    };
  }, []);
  useEffect(() => {
    let active = true;
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => {
        if (active) setOfflineInstallFailed(true);
      });
    }
    return () => {
      active = false;
    };
  }, []);
  useEffect(
    () => () => {
      if (restoredImage) URL.revokeObjectURL(restoredImage.url);
    },
    [restoredImage],
  );
  useEffect(() => {
    if ((result || comparison) && !settingsVisible) {
      resultRegion.current?.focus({ preventScroll: true });
      resultRegion.current?.scrollIntoView?.({
        block: 'start',
        behavior: 'auto',
      });
    }
  }, [result, comparison, settingsVisible]);
  useEffect(() => {
    if (!settingsVisible && restoreSettingsFocus.current) {
      restoreSettingsFocus.current = false;
      settingsButton.current?.focus();
    }
  }, [settingsVisible]);

  const cancel = () => {
    requestVersion.current += 1;
    requestController.current?.abort();
    requestController.current = null;
    setPending(null);
  };

  const runDemo = async (demo: DemoSummary) => {
    cancel();
    const version = requestVersion.current;
    const controller = new AbortController();
    requestController.current = controller;
    setPending('demo');
    setError(null);
    setSaveError(null);
    try {
      const nextResult = await loadDemo(demo.id, controller.signal);
      if (version !== requestVersion.current) return;
      setSelection(null);
      setOriginalUrl(demo.image_url);
      setResult(nextResult);
      setComparison(null);
      setActiveInbox(null);
      setInitialSection(undefined);
      setRestoredImage(null);
      setSavedInstructionId(null);
      setCheckedDocumentIds([]);
    } catch (failure) {
      if (version === requestVersion.current && !controller.signal.aborted)
        setError(describeError(failure));
    } finally {
      if (version === requestVersion.current) {
        setPending(null);
        requestController.current = null;
      }
    }
  };

  const openInboxResult = (notice: OpenInboxNotice) => {
    cancel();
    const url = URL.createObjectURL(notice.file);
    setSelection({ file: notice.file, url });
    setOriginalUrl(url);
    setResult(notice.result);
    setComparison(null);
    setActiveInbox({ id: notice.id, posterCopies: notice.posterCopies });
    setInitialSection(notice.target);
    setCheckedDocumentIds(inboxProgress[notice.id] ?? []);
    setSavedInstructionId(inboxSavedIds[notice.id] ?? null);
    setRestoredImage(null);
    setSaveError(null);
    setError(null);
  };

  const startOver = () => {
    cancel();
    setSelection(null);
    setResult(null);
    setComparison(null);
    setOriginalUrl(null);
    setError(null);
    setSaveError(null);
    setSavedInstructionId(null);
    setRestoredImage(null);
    setCheckedDocumentIds([]);
    setActiveInbox(null);
    setInitialSection(undefined);
  };

  const hasResult = Boolean(result || comparison);

  const saveCurrentInstruction = async () => {
    if (!result || saving || savedInstructionId) return;
    setSaving(true);
    setSaveError(null);
    const version = requestVersion.current;
    try {
      let image: Blob;
      let imageName: string;
      if (restoredImage) {
        ({ image, imageName } = restoredImage);
      } else if (selection) {
        image = selection.file;
        imageName = selection.file.name;
      } else if (result.synthetic && originalUrl) {
        image = await prepareExampleForSaving(originalUrl);
        imageName = 'example-notice.png';
      } else {
        throw new Error(
          'The original photo is unavailable. Please upload the notice again.',
        );
      }
      const saved = await saveInstruction({
        result,
        image,
        imageName,
        checkedDocumentIds,
      });
      if (version === requestVersion.current) {
        setSavedInstructionId(saved.id);
        if (activeInboxId)
          setInboxSavedIds((previous) => ({
            ...previous,
            [activeInboxId]: saved.id,
          }));
      }
    } catch (saveFailure) {
      if (version === requestVersion.current)
        setSaveError(describeError(saveFailure));
    } finally {
      setSaving(false);
    }
  };

  const openSavedInstruction = (entry: SavedInstruction) => {
    cancel();
    const url = URL.createObjectURL(entry.image);
    setSelection(null);
    setRestoredImage({ image: entry.image, imageName: entry.imageName, url });
    setOriginalUrl(url);
    setResult(entry.result);
    setComparison(null);
    setSavedInstructionId(entry.id);
    setCheckedDocumentIds(entry.checkedDocumentIds);
    setSaveError(null);
    setError(null);
    setLibraryVisible(false);
    setActiveInbox(null);
    setInitialSection(undefined);
  };

  const changeDocumentProgress = (ids: string[]) => {
    setCheckedDocumentIds(ids);
    if (activeInboxId)
      setInboxProgress((previous) => ({ ...previous, [activeInboxId]: ids }));
    if (!savedInstructionId) return;
    const id = savedInstructionId;
    const version = requestVersion.current;
    // Writes are serialized so rapid taps cannot leave an older progress state saved.
    const write = progressWrites.current.then(() =>
      updateSavedProgress(id, ids),
    );
    progressWrites.current = write.catch((failure: unknown) => {
      if (version === requestVersion.current)
        setSaveError(
          `Checklist changes could not be saved. ${describeError(failure)}`,
        );
    });
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="wordmark" href="/" aria-label="UniVis home">
          <span className="brand-mark">
            <Route size={23} strokeWidth={2.5} aria-hidden="true" />
          </span>
          Uni<span>Vis</span>
        </a>
        <div className="header-actions">
          <button
            className="library-toggle"
            type="button"
            aria-label="Saved instructions"
            title="Saved instructions"
            aria-pressed={libraryVisible}
            disabled={Boolean(pending) || saving}
            onClick={() => {
              setSettingsVisible(false);
              setLibraryVisible((value) => (settingsVisible ? true : !value));
            }}
          >
            <Bookmark size={18} aria-hidden="true" />
          </button>
          <button
            ref={settingsButton}
            className="settings-toggle"
            type="button"
            aria-label="Settings"
            title="Settings"
            aria-expanded={settingsVisible}
            onClick={() => {
              setOpenProfile(false);
              if (settingsVisible) restoreSettingsFocus.current = true;
              setSettingsVisible((value) => !value);
            }}
          >
            <SettingsIcon size={20} aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      </header>
      <main>
        <div hidden={settingsVisible}>
          {offline && (
            <p className="offline-note" role="status">
              Offline · Open your saved notices. Connect to analyze a new photo.
            </p>
          )}
          {offlineInstallFailed && (
            <p className="offline-note" role="status">
              Offline access could not be enabled. Saved notices still open
              while this page is available.
            </p>
          )}
          <NoticeInbox
            intro={
              <section className="intro">
                <h1>
                  Find the notices
                  <br />
                  <em>that matter to you</em>
                </h1>
                <section
                  className="home-priorities"
                  aria-label="Your priorities"
                >
                  <SlidersHorizontal size={22} aria-hidden="true" />
                  <div>
                    <h2>
                      {prioritiesSet
                        ? 'Your priorities are ready'
                        : 'What matters to you?'}
                    </h2>
                    <p>
                      {prioritiesSet
                        ? 'Notice priorities use your interests and goals.'
                        : 'Choose interests and goals to personalize the priority shown on each poster. You can skip this.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={editProfile}
                  >
                    {prioritiesSet ? 'Edit priorities' : 'Set up priorities'}
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                </section>
              </section>
            }
            config={config}
            offline={offline}
            profile={personal.profile}
            feedbackEntries={personal.feedback}
            active={!hasResult && !libraryVisible && !settingsVisible}
            onOpen={openInboxResult}
            onComparison={(next, file) => {
              cancel();
              const url = URL.createObjectURL(file);
              setSelection({ file, url });
              setOriginalUrl(url);
              setResult(null);
              setComparison(next);
              setActiveInbox(null);
              setInitialSection(undefined);
              setError(null);
            }}
          />
          {libraryVisible ? (
            <SavedInstructions
              onOpen={openSavedInstruction}
              onBack={() => setLibraryVisible(false)}
              onChanged={(deletedId) => {
                if (deletedId === savedInstructionId)
                  setSavedInstructionId(null);
                setInboxSavedIds((previous) =>
                  Object.fromEntries(
                    Object.entries(previous).filter(
                      ([, id]) => id !== deletedId,
                    ),
                  ),
                );
              }}
            />
          ) : (
            <>
              {configError && !offline && (
                <div className="bootstrap-error">
                  <ErrorNotice message={configError} />
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      setConfigError(null);
                      setDemoError(null);
                      setConfigAttempt((value) => value + 1);
                    }}
                  >
                    Retry loading
                  </button>
                </div>
              )}
              {!hasResult && error && (
                <ErrorNotice message={error} onDismiss={() => setError(null)} />
              )}
              {pending && (
                <div className="processing-state" role="status">
                  <LoaderCircle className="spin" size={24} />
                  <strong>Opening example…</strong>
                  <button
                    className="text-button"
                    type="button"
                    onClick={cancel}
                  >
                    Cancel
                  </button>
                </div>
              )}

              {!hasResult && (
                <>
                  <section className="demo-section">
                    <div className="demo-heading">
                      <div>
                        <h2>Try an example</h2>
                      </div>
                      <span className="demo-free-tag">
                        Sample notices · no upload needed
                      </span>
                    </div>
                    {demoError && (
                      <p className="availability-note">{demoError}</p>
                    )}
                    <div className="demo-grid">
                      {demos.map((demo, index) => (
                        <button
                          className={`demo-card demo-${index}`}
                          type="button"
                          disabled={Boolean(pending)}
                          key={demo.id}
                          onClick={() => void runDemo(demo)}
                        >
                          <div className="demo-thumbnail">
                            <img src={demo.image_url} alt="" />
                          </div>
                          <div className="demo-card-content">
                            <h3>{demo.title}</h3>
                            <span className="demo-link">
                              Open example
                              <ArrowRight size={16} aria-hidden="true" />
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                </>
              )}

              {hasResult && (
                <div
                  className="results-region"
                  ref={resultRegion}
                  tabIndex={-1}
                  aria-label="Generated instructions"
                >
                  <div className="results-toolbar">
                    <button
                      className="text-button"
                      type="button"
                      onClick={startOver}
                      disabled={saving}
                    >
                      <ChevronLeft size={17} aria-hidden="true" />
                      {activeInboxId ? 'Back to notices' : 'Try another notice'}
                    </button>
                    {result && (
                      <button
                        className="secondary-button save-button"
                        type="button"
                        disabled={saving || Boolean(savedInstructionId)}
                        onClick={() => void saveCurrentInstruction()}
                      >
                        {saving ? (
                          <LoaderCircle
                            className="spin"
                            size={17}
                            aria-hidden="true"
                          />
                        ) : savedInstructionId ? (
                          <CheckCheck size={17} aria-hidden="true" />
                        ) : (
                          <Bookmark size={17} aria-hidden="true" />
                        )}
                        {saving
                          ? 'Saving…'
                          : savedInstructionId
                            ? 'Saved'
                            : 'Save instructions'}
                      </button>
                    )}
                  </div>
                  {savedInstructionId && (
                    <p className="save-confirmation" role="status">
                      Saved on this device.
                    </p>
                  )}
                  {saveError && (
                    <ErrorNotice
                      message={saveError}
                      onDismiss={() => setSaveError(null)}
                    />
                  )}
                  {error && (
                    <ErrorNotice
                      message={error}
                      onDismiss={() => setError(null)}
                    />
                  )}
                  {result && (
                    <InstructionResult
                      result={result}
                      initialSection={initialSection}
                      posterPriority={posterPriority ?? undefined}
                      profile={personal.profile}
                      profileError={personal.error}
                      feedbackEntries={personal.feedback}
                      onFeedback={personal.setFeedback}
                      onSimilarFeedback={updateSimilar}
                      onEditProfile={editProfile}
                      debugEnabled={Boolean(config?.debug_enabled)}
                      originalUrl={originalUrl ?? undefined}
                      checkedDocumentIds={checkedDocumentIds}
                      onDocumentProgressChange={changeDocumentProgress}
                      documentProgressDisabled={saving}
                    />
                  )}
                  {comparison && (
                    <section className="comparison-results">
                      <div className="comparison-heading">
                        <span className="eyebrow">RESEARCH VIEW</span>
                        <h1>Same notice. Different models.</h1>
                        <p>Compare instructions and unclear details.</p>
                      </div>
                      {comparison.results.map((entry, index) => (
                        <section
                          className="model-result"
                          key={`${entry.model}-${index}`}
                        >
                          <h2 className="model-name">{entry.model}</h2>
                          {entry.error && (
                            <ErrorNotice message={entry.error.message} />
                          )}
                          {entry.result && (
                            <InstructionResult
                              result={entry.result}
                              profile={personal.profile}
                              profileError={personal.error}
                              feedbackEntries={personal.feedback}
                              onFeedback={personal.setFeedback}
                              onSimilarFeedback={updateSimilar}
                              onEditProfile={editProfile}
                              debugEnabled={Boolean(config?.debug_enabled)}
                              originalUrl={originalUrl ?? undefined}
                            />
                          )}
                          {!entry.result && !entry.error && (
                            <ErrorNotice message="This model returned no usable result." />
                          )}
                        </section>
                      ))}
                    </section>
                  )}
                  {originalUrl && (
                    <details className="transparency-details original-details">
                      <summary>
                        <img
                          className="original-thumbnail"
                          src={originalUrl}
                          alt="Source notice preview"
                        />
                        <span>View original image</span>
                        <span className="expand-symbol" aria-hidden="true">
                          +
                        </span>
                      </summary>
                      <div className="original-image-view">
                        <img
                          src={originalUrl}
                          alt={
                            result?.synthetic
                              ? 'Synthetic source notice for this example'
                              : 'Original uploaded notice'
                          }
                        />
                        <a
                          href={originalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open full-size image
                          <ArrowRight size={16} aria-hidden="true" />
                        </a>
                      </div>
                    </details>
                  )}
                  <p className="result-review-note">
                    Check important dates and application details in the
                    original.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
        {settingsVisible && (
          <Settings
            onSave={() => {
              const profileSaved = personal.save();
              const appearanceSaved = appearance.save();
              return profileSaved && appearanceSaved;
            }}
            profile={personal.profile}
            onProfileChange={personal.updateProfile}
            onClearProfile={personal.clear}
            profileError={personal.error}
            interpretAvailable={Boolean(config?.live_available) && !offline}
            openProfile={openProfile}
            theme={appearance.theme}
            accent={appearance.accent}
            fontSize={appearance.fontSize}
            onThemeChange={appearance.setTheme}
            onAccentChange={appearance.setAccent}
            onFontSizeChange={appearance.setFontSize}
            onBack={() => {
              restoreSettingsFocus.current = true;
              setSettingsVisible(false);
            }}
          />
        )}
      </main>
      <footer className="site-footer">
        <span>UniVis</span>
        <span>Prototype</span>
      </footer>
    </div>
  );
}
