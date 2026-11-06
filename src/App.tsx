import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  ArrowRight,
  Bookmark,
  Camera,
  CheckCheck,
  ChevronLeft,
  CircleAlert,
  ImagePlus,
  LoaderCircle,
  Route,
  Settings as SettingsIcon,
  Upload,
  X,
} from 'lucide-react';
import {
  type AnalysisResult,
  type ComparisonResult,
  type DemoSummary,
  type PublicConfig,
} from '../shared/schema';
import {
  analyzeImage,
  compareImage,
  loadConfig,
  loadDemo,
  loadDemos,
} from './api';
import { InstructionResult, PrivacyNote } from './components/Instructions';
import { Settings } from './components/Settings';
import { useAppearance } from './theme';
import { useUserProfile } from './profile';
import type { Category } from '../shared/profile';
import { CameraCapture } from './components/CameraCapture';
import { PhotoEditor } from './components/PhotoEditor';
import { MAX_UPLOAD_BYTES } from './imageUpload';
import { SavedInstructions } from './components/SavedInstructions';
import {
  saveInstruction,
  updateSavedProgress,
  type SavedInstruction,
} from './savedInstructions';
import { prepareExampleForSaving } from './saveSourceImage';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
type Selection = { file: File; url: string };
type PendingRequest = 'analysis' | 'comparison' | 'demo' | null;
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
  const [dragging, setDragging] = useState(false);
  const [model, setModel] = useState('');
  const [libraryVisible, setLibraryVisible] = useState(false);
  const [savedInstructionId, setSavedInstructionId] = useState<string | null>(
    null,
  );
  const [restoredImage, setRestoredImage] = useState<RestoredImage | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [editorVisible, setEditorVisible] = useState(false);
  const [adjustedPhoto, setAdjustedPhoto] = useState<Selection | null>(null);
  const [checkedDocumentIds, setCheckedDocumentIds] = useState<string[]>([]);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [offlineInstallFailed, setOfflineInstallFailed] = useState(false);
  const progressWrites = useRef<Promise<unknown>>(Promise.resolve());
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const restoreSettingsFocus = useRef(false);
  const focusCameraButton = useRef(false);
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
  useEffect(
    () => () => {
      if (adjustedPhoto) URL.revokeObjectURL(adjustedPhoto.url);
    },
    [adjustedPhoto],
  );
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
    if (!cameraVisible && focusCameraButton.current) {
      focusCameraButton.current = false;
      cameraButton.current?.focus();
    }
  }, [cameraVisible]);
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

  const chooseFile = (file: File | undefined) => {
    if (!file) return;
    const missingTypeWithSupportedName =
      !file.type && /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!imageTypes.has(file.type) && !missingTypeWithSupportedName) {
      setError(
        /\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/i.test(file.type)
          ? 'This HEIC photo cannot be opened here. Export it as JPG or use Take Photo.'
          : 'Choose a JPG, JPEG, PNG, or WEBP image. Other file types are not supported.',
      );
      return;
    }
    if (!config) {
      setError(
        'The application is still loading its upload settings. Please try again in a moment.',
      );
      return;
    }
    if (file.size > config.max_image_bytes) {
      setError(
        `This image is too large. Choose an image smaller than ${(config.max_image_bytes / 1024 / 1024).toFixed(0)} MB.`,
      );
      return;
    }
    if (!file.size) {
      setError('This image file is empty. Choose another photo.');
      return;
    }
    cancel();
    // Some phone pickers omit MIME metadata; the server still checks the actual bytes.
    const selectedFile = file.type
      ? file
      : new File([file], file.name, {
          type: /\.png$/i.test(file.name)
            ? 'image/png'
            : /\.webp$/i.test(file.name)
              ? 'image/webp'
              : 'image/jpeg',
          lastModified: file.lastModified,
        });
    setSelection({
      file: selectedFile,
      url: URL.createObjectURL(selectedFile),
    });
    setResult(null);
    setComparison(null);
    setOriginalUrl(null);
    setError(null);
    setSaveError(null);
    setSavedInstructionId(null);
    setRestoredImage(null);
    setAdjustedPhoto(null);
    setCheckedDocumentIds([]);
    setEditorVisible(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length !== 1) {
      setError('Choose one notice image at a time.');
      return;
    }
    chooseFile(event.dataTransfer.files[0]);
  };

  const run = async (
    kind: Exclude<PendingRequest, null>,
    demo?: DemoSummary,
  ) => {
    if (kind !== 'demo' && !selection) return;
    cancel();
    const version = requestVersion.current;
    const controller = new AbortController();
    requestController.current = controller;
    setPending(kind);
    setError(null);
    setSaveError(null);
    setSavedInstructionId(null);
    setRestoredImage(null);
    setCheckedDocumentIds([]);
    try {
      if (kind === 'demo' && demo) {
        const nextResult = await loadDemo(demo.id, controller.signal);
        if (version !== requestVersion.current) return;
        setSelection(null);
        setOriginalUrl(demo.image_url);
        setResult(nextResult);
        setComparison(null);
      } else if (kind === 'comparison' && selection) {
        const nextComparison = await compareImage(
          adjustedPhoto?.file ?? selection.file,
          controller.signal,
        );
        if (version !== requestVersion.current) return;
        setOriginalUrl(selection.url);
        setComparison(nextComparison);
        setResult(null);
      } else if (selection) {
        const nextResult = await analyzeImage(
          adjustedPhoto?.file ?? selection.file,
          controller.signal,
          model || undefined,
        );
        if (version !== requestVersion.current) return;
        setOriginalUrl(selection.url);
        setResult(nextResult);
        setComparison(null);
      }
    } catch (requestError) {
      if (version === requestVersion.current && !controller.signal.aborted)
        setError(describeError(requestError));
    } finally {
      if (version === requestVersion.current) {
        setPending(null);
        requestController.current = null;
      }
    }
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
    setAdjustedPhoto(null);
    setCheckedDocumentIds([]);
    setEditorVisible(false);
    fileInput.current?.focus();
  };

  const hasResult = Boolean(result || comparison);
  const liveDisabled = offline || !config?.live_available;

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
      if (version === requestVersion.current) setSavedInstructionId(saved.id);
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
    setAdjustedPhoto(null);
    setRestoredImage({ image: entry.image, imageName: entry.imageName, url });
    setOriginalUrl(url);
    setResult(entry.result);
    setComparison(null);
    setSavedInstructionId(entry.id);
    setCheckedDocumentIds(entry.checkedDocumentIds);
    setSaveError(null);
    setError(null);
    setLibraryVisible(false);
  };

  const changeDocumentProgress = (ids: string[]) => {
    setCheckedDocumentIds(ids);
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
        <a className="wordmark" href="/" aria-label="VisNotice home">
          <span className="brand-mark">
            <Route size={23} strokeWidth={2.5} aria-hidden="true" />
          </span>
          Vis<span>Notice</span>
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
          {libraryVisible ? (
            <SavedInstructions
              onOpen={openSavedInstruction}
              onBack={() => setLibraryVisible(false)}
              onChanged={(deletedId) => {
                if (deletedId === savedInstructionId)
                  setSavedInstructionId(null);
              }}
            />
          ) : (
            <>
              {!hasResult && (
                <section className="intro">
                  <h1>
                    Find what matters
                    <br />
                    <em>in a notice.</em>
                  </h1>
                </section>
              )}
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
              {!hasResult && (
                <section
                  className="upload-section"
                  aria-label="Upload a notice"
                >
                  <input
                    className="visually-hidden"
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    aria-label="Upload notice image"
                    onChange={(event) => {
                      chooseFile(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                  {!selection ? (
                    <div
                      className={`drop-zone ${dragging ? 'is-dragging' : ''}`}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={onDrop}
                    >
                      <div className="upload-icon">
                        <ImagePlus
                          size={32}
                          strokeWidth={1.7}
                          aria-hidden="true"
                        />
                      </div>
                      <h2>Drop your notice here</h2>
                      <p>Upload a photo or use your phone’s camera.</p>
                      <div className="upload-actions">
                        <button
                          className="primary-button"
                          type="button"
                          disabled={!config || Boolean(pending)}
                          onClick={() => fileInput.current?.click()}
                        >
                          <Upload size={18} aria-hidden="true" />
                          Upload Image
                        </button>
                        <button
                          className="secondary-button"
                          ref={cameraButton}
                          type="button"
                          disabled={!config || Boolean(pending)}
                          onClick={() => setCameraVisible(true)}
                        >
                          <Camera size={18} aria-hidden="true" />
                          Take Photo
                        </button>
                      </div>
                      <span className="file-format">
                        JPG, PNG or WEBP
                        {config &&
                          ` · up to ${(config.max_image_bytes / 1024 / 1024).toFixed(0)} MB`}
                      </span>
                    </div>
                  ) : (
                    <div className="selected-image-card">
                      <div className="preview-top">
                        <span>
                          <CheckCheck size={17} aria-hidden="true" />
                          Image ready
                        </span>
                        <div className="preview-actions">
                          <button
                            className="text-button"
                            type="button"
                            disabled={Boolean(pending)}
                            onClick={() => setEditorVisible(true)}
                          >
                            Adjust photo
                          </button>
                          {adjustedPhoto && (
                            <button
                              className="text-button"
                              type="button"
                              disabled={Boolean(pending)}
                              onClick={() => setAdjustedPhoto(null)}
                            >
                              Use original
                            </button>
                          )}
                          <button
                            className="text-button"
                            ref={cameraButton}
                            type="button"
                            disabled={Boolean(pending)}
                            onClick={() => setCameraVisible(true)}
                          >
                            <Camera size={16} aria-hidden="true" />
                            Retake photo
                          </button>
                          <button
                            className="text-button"
                            type="button"
                            disabled={Boolean(pending)}
                            onClick={() => fileInput.current?.click()}
                          >
                            Change image
                          </button>
                        </div>
                      </div>
                      <div className="image-preview">
                        <img
                          src={adjustedPhoto?.url ?? selection.url}
                          alt="Preview of the selected notice"
                        />
                      </div>
                      <div className="preview-bottom">
                        <p className="filename">
                          {selection.file.name}
                          <span>
                            {(selection.file.size / 1024 / 1024).toFixed(2)} MB
                          </span>
                        </p>
                        <button
                          className="primary-button"
                          type="button"
                          disabled={Boolean(pending) || liveDisabled}
                          onClick={() => void run('analysis')}
                        >
                          Generate Instructions
                          <ArrowRight size={18} aria-hidden="true" />
                        </button>
                      </div>
                      <p className="photo-tip">
                        Check that the small print is sharp and there’s no
                        glare.
                      </p>
                      {adjustedPhoto && (
                        <p className="photo-tip">
                          Adjusted copy for analysis. Saving keeps the original
                          photo.
                        </p>
                      )}
                      {selection.file.size > MAX_UPLOAD_BYTES && (
                        <p className="photo-tip">
                          Large photos are compressed for analysis. This preview
                          shows the original.
                        </p>
                      )}
                    </div>
                  )}
                  {error && (
                    <ErrorNotice
                      message={error}
                      onDismiss={() => setError(null)}
                    />
                  )}
                  {pending && (
                    <div className="processing-state" role="status">
                      <LoaderCircle
                        className="spin"
                        size={24}
                        aria-hidden="true"
                      />
                      <div>
                        <strong>
                          {pending === 'demo'
                            ? 'Opening example…'
                            : pending === 'comparison'
                              ? 'Comparing models…'
                              : 'Analyzing notice…'}
                        </strong>
                        <p>
                          {pending === 'demo'
                            ? 'Loading the sample notice.'
                            : 'This may take a moment.'}
                        </p>
                      </div>
                      <button
                        className="text-button"
                        type="button"
                        onClick={cancel}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  {config && !config.live_available && (
                    <p className="availability-note">
                      <InfoDot />
                      Photo analysis is unavailable. You can still try an
                      example.
                    </p>
                  )}
                  {!config && !configError && (
                    <p className="availability-note" role="status">
                      Loading…
                    </p>
                  )}
                  <PrivacyNote />
                  {config &&
                    (config.debug_enabled || config.comparison_enabled) && (
                      <details className="experiment-settings">
                        <summary>Research controls</summary>
                        <div>
                          {config.models.length > 0 && (
                            <label>
                              Analysis model
                              <select
                                value={model}
                                onChange={(event) =>
                                  setModel(event.target.value)
                                }
                                disabled={Boolean(pending)}
                              >
                                <option value="">Server default</option>
                                {config.models.map((name) => (
                                  <option key={name} value={name}>
                                    {name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {config.comparison_enabled && (
                            <>
                              <p>
                                Run this image through the configured comparison
                                models. Each model makes a separate API request.
                              </p>
                              <button
                                className="secondary-button"
                                type="button"
                                disabled={
                                  !selection || Boolean(pending) || liveDisabled
                                }
                                onClick={() => void run('comparison')}
                              >
                                Compare models
                              </button>
                            </>
                          )}
                        </div>
                      </details>
                    )}
                </section>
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
                          onClick={() => void run('demo', demo)}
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
                      Try another notice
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
            profile={personal.profile}
            onProfileChange={personal.updateProfile}
            onClearProfile={personal.clear}
            profileError={personal.error}
            interpretAvailable={Boolean(config?.live_available) && !offline}
            openProfile={openProfile}
            theme={appearance.theme}
            fontSize={appearance.fontSize}
            onThemeChange={appearance.setTheme}
            onFontSizeChange={appearance.setFontSize}
            onBack={() => {
              restoreSettingsFocus.current = true;
              setSettingsVisible(false);
            }}
          />
        )}
      </main>
      <footer className="site-footer">
        <span>VisNotice</span>
        <span>Prototype</span>
      </footer>
      {cameraVisible && (
        <CameraCapture
          onClose={() => setCameraVisible(false)}
          onPhoto={(file) => {
            focusCameraButton.current = true;
            chooseFile(file);
            setCameraVisible(false);
          }}
          onUpload={() => {
            setCameraVisible(false);
            fileInput.current?.click();
          }}
        />
      )}
      {editorVisible && selection && (
        <PhotoEditor
          file={selection.file}
          url={selection.url}
          onClose={() => setEditorVisible(false)}
          onApply={(file) => {
            setAdjustedPhoto({ file, url: URL.createObjectURL(file) });
            setEditorVisible(false);
          }}
        />
      )}
    </div>
  );
}

function InfoDot() {
  return <CircleAlert size={16} aria-hidden="true" />;
}
