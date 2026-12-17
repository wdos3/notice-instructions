import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  LayoutGrid,
  ListChecks,
  Check,
  CheckCheck,
  CircleAlert,
  ClipboardList,
  FileText,
  GraduationCap,
  Info,
  Mail,
  MessageCircle,
  MapPin,
  PencilLine,
  Phone,
  Search,
  Send,
  Users,
  Wallet,
  ExternalLink,
  X,
  ZoomIn,
  type LucideIcon,
} from 'lucide-react';
import {
  confirmed,
  getLinkedFact,
  type ActionStep,
  type ActionGroup,
  type ActionLink,
  type Analysis,
  type AnalysisResult,
  type Deadline,
  type Fact,
  type Location,
} from '../../shared/schema';
import {
  classifyNotice,
  priorityLabels,
  type PriorityLevel,
  type NoticePriority,
} from '../../shared/priority';
import {
  hasPreferences,
  type UserProfile,
  type Category,
  type RelevanceFeedback as Feedback,
  type ProfileStore,
} from '../../shared/profile';
import { supportedRelevance } from '../../shared/relevance';
import { useNoticeFeedbackKey } from '../profile';
import { RelevanceFeedback } from './RelevanceFeedback';
import { createDisplayPlan } from '../../shared/displayPlan';
import type { OverviewSection } from '../../shared/overview';
import { safeContactLink } from '../contact';
import { detailDateLabel, detailDateStatus } from '../overviewDate';
import type { PosterPriority } from '../posterPriority';
import { posterStatuses, type PosterStatus } from '../posterStatus';
import { samePresentationText } from '../visualText';
import { CalendarVisual, NumericText, StructuredFact } from './VisualFacts';

type InstructionContext = { analysis: Analysis; factIdPrefix: string };
type FactSection = ActionLink['section'];

const sectionLabels: Record<FactSection, { label: string; icon: LucideIcon }> =
  {
    deadlines: { label: 'Date', icon: CalendarDays },
    locations: { label: 'Location', icon: MapPin },
    eligibility: { label: 'Eligibility', icon: Users },
    requirements: { label: 'Requirements', icon: ClipboardList },
    documents_required: { label: 'Documents', icon: FileText },
    benefits: { label: 'Support', icon: Wallet },
    warnings: { label: 'Warning', icon: CircleAlert },
    contact: { label: 'Contact', icon: Mail },
  };

const priorityIcons: Record<PriorityLevel, LucideIcon> = {
  important: CircleAlert,
  potential: Info,
  skippable: Check,
};
const priorityLevels: PriorityLevel[] = ['important', 'potential', 'skippable'];
function ImportanceBadge({ level }: { level: PosterStatus }) {
  const Icon =
    level === 'expired' ? posterStatuses.expired.Icon : priorityIcons[level];
  return (
    <span className={`importance-badge importance-${level}`}>
      <Icon size={16} aria-hidden="true" />
      {level === 'expired'
        ? posterStatuses.expired.label
        : priorityLabels[level]}
    </span>
  );
}

function factId(prefix: string | undefined, id: string) {
  return prefix ? `${prefix}-fact-${id}` : undefined;
}

type SourceSelection = { label: string; text: string; quotes: string[] };
const SourceContext = createContext<
  ((selection: SourceSelection) => void) | null
>(null);

function SourceCheck({ label, text, quotes }: SourceSelection) {
  const selectSource = useContext(SourceContext);
  if (!selectSource || !quotes.some((quote) => quote.trim())) return null;
  return (
    <button
      type="button"
      className="source-check"
      onClick={() => selectSource({ label, text, quotes })}
      aria-label={`Check source: ${label}`}
      title="Check source"
    >
      <Search size={18} aria-hidden="true" />
      <span className="visually-hidden">Check source</span>
    </button>
  );
}

function SourceDialog({
  selection,
  originalUrl,
  language,
  onClose,
}: {
  selection: SourceSelection;
  originalUrl?: string;
  language: string | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
  }, []);
  return (
    <dialog
      ref={dialog}
      className="source-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClose={onClose}
    >
      <div className="source-dialog-heading">
        <h2 id={titleId}>{selection.label}</h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="Close source"
        >
          <X size={24} />
        </button>
      </div>
      <p>{selection.text}</p>
      <h3>Source text</h3>
      {selection.quotes
        .filter((quote) => quote.trim())
        .map((quote, index) => (
          <blockquote lang={language || undefined} key={index}>
            {quote}
          </blockquote>
        ))}
      <p className="source-note">Compare this reading with the photo.</p>
      {originalUrl ? (
        <>
          <label className="source-zoom">
            <ZoomIn size={19} aria-hidden="true" /> Zoom
            <input
              type="range"
              min="100"
              max="400"
              step="25"
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
            <output>{zoom}%</output>
          </label>
          <div className="source-image-viewport">
            <img
              src={originalUrl}
              alt="Original notice for checking source text"
              style={{ width: `${zoom}%` }}
            />
          </div>
        </>
      ) : (
        <p className="source-note">Original photo unavailable.</p>
      )}
    </dialog>
  );
}

function supportedActionFacts(action: ActionStep, context: InstructionContext) {
  if (action.certainty !== 'confirmed' || action.reason !== null) return [];
  return context.analysis.action_links.flatMap((link) => {
    const target = getLinkedFact(context.analysis, link);
    if (
      link.action_id !== action.id ||
      link.certainty !== 'confirmed' ||
      link.reason !== null ||
      !link.source_quote.trim() ||
      !target ||
      target.certainty !== 'confirmed' ||
      target.reason !== null ||
      !target.source_quote.trim()
    )
      return [];
    const text = 'display_text' in target ? target.display_text : target.text;
    return [{ link, target, text }];
  });
}

function ActionContext({
  action,
  context,
}: {
  action: ActionStep;
  context: InstructionContext;
}) {
  const links = supportedActionFacts(action, context);
  if (!links.length) return null;
  const contextGroups: (typeof links)[] = [];
  for (const entry of links) {
    // A single section link avoids repeated generic chips while retaining every
    // supported relationship and its complete accessible description.
    const existing =
      !('label' in entry.target) &&
      contextGroups.find(
        (group) => group[0].link.section === entry.link.section,
      );
    if (existing) existing.push(entry);
    else contextGroups.push([entry]);
  }
  return (
    <ul className="action-context" aria-label="Related details">
      {contextGroups.map((entries) => {
        const { link, target } = entries[0];
        const { icon: Icon, label } = sectionLabels[link.section];
        const caption = 'label' in target ? target.label : label;
        return (
          <li key={`${link.section}-${link.fact_id}`}>
            <a
              href={`#${factId(context.factIdPrefix, link.fact_id)}`}
              data-context-section={link.section}
              data-context-id={link.fact_id}
              data-context-ids={entries
                .map((entry) => entry.link.fact_id)
                .join(',')}
              aria-label={`${caption}: ${entries.map((entry) => entry.text).join('; ')}`}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{caption}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

const icons: Record<ActionStep['icon'], LucideIcon> = {
  users: Users,
  document: FileText,
  edit: PencilLine,
  send: Send,
  calendar: CalendarDays,
  check: CheckCheck,
  search: Search,
  location: MapPin,
  money: Wallet,
};

export function InstructionStep({
  action,
  position,
  context,
  children,
  conditionShownAt,
}: {
  action: ActionStep;
  position?: number;
  context?: InstructionContext;
  children?: ReactNode;
  conditionShownAt?: string;
}) {
  const Icon = icons[action.icon];
  const branch =
    action.participation === 'optional' ||
    action.participation === 'conditional';
  const repeatsFact =
    context &&
    supportedActionFacts(action, context).some((entry) =>
      samePresentationText(action.instruction, entry.text),
    );
  const hasDescription =
    !samePresentationText(action.title, action.instruction) && !repeatsFact;
  const progressiveDescription = branch && action.importance === 'normal';
  return (
    <div
      className={`instruction-step ${action.importance === 'critical' ? 'step-critical' : ''} ${branch ? 'step-branch' : ''}`}
      id={context ? `${context.factIdPrefix}-action-${action.id}` : undefined}
      data-action-id={action.id}
      data-participation={action.participation}
      aria-describedby={conditionShownAt}
    >
      {branch && (
        <span className="participation-label">
          {action.participation === 'optional' ? 'Optional' : 'Conditional'}
        </span>
      )}
      {action.condition && !conditionShownAt && (
        <p className="action-condition">
          <CircleAlert size={16} aria-hidden="true" /> {action.condition}
        </p>
      )}
      {action.stage && <span className="stage-label">{action.stage}</span>}
      <div className="step-top">
        {position !== undefined && (
          <span className="step-number">
            {String(position).padStart(2, '0')}
          </span>
        )}
        <Icon size={28} aria-hidden="true" />
        <SourceCheck
          label={action.title}
          text={[
            action.instruction,
            ...(action.stage ? [`Stage: ${action.stage}`] : []),
            ...(action.condition ? [`Condition: ${action.condition}`] : []),
          ].join('\n')}
          quotes={[
            ...new Set([
              ...action.source_quotes,
              ...(action.attachment_source_quote
                ? [action.attachment_source_quote]
                : []),
            ]),
          ]}
        />
      </div>
      <h4>
        <NumericText text={action.title} />
      </h4>
      {hasDescription &&
        (progressiveDescription ? (
          <details className="stage-description">
            <summary>
              {action.participation === 'optional'
                ? 'Optional details'
                : 'Stage details'}
            </summary>
            <p>
              <NumericText text={action.instruction} />
            </p>
          </details>
        ) : (
          <p>
            <NumericText text={action.instruction} />
          </p>
        ))}
      {context && <ActionContext action={action} context={context} />}
      {action.importance === 'critical' && (
        <span className="critical-label">
          <CircleAlert size={15} aria-hidden="true" />
          Important
        </span>
      )}
      {children}
    </div>
  );
}

export function InstructionFlow({
  actions,
  groups = [],
  context,
}: {
  actions: ActionStep[];
  groups?: ActionGroup[];
  context?: InstructionContext;
}) {
  const flowId = useId();
  if (!actions.length) return <EmptyInstructions />;
  const actionById = new Map(actions.map((action) => [action.id, action]));
  const attachmentParents = new Map<string, string>();
  for (const action of actions) {
    if (
      !action.attach_to_action_id ||
      !action.attachment_source_quote?.trim() ||
      action.certainty !== 'confirmed' ||
      action.reason !== null
    )
      continue;
    const parent = actionById.get(action.attach_to_action_id);
    if (
      !parent ||
      parent.group_id !== action.group_id ||
      parent.certainty !== 'confirmed' ||
      parent.reason !== null
    )
      continue;
    const seen = new Set([action.id]);
    let cursor: ActionStep | undefined = parent;
    let invalidAncestor = false;
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      if (!cursor.attach_to_action_id) {
        cursor = undefined;
        break;
      }
      const ancestor = actionById.get(cursor.attach_to_action_id);
      if (
        !ancestor ||
        !cursor.attachment_source_quote?.trim() ||
        ancestor.certainty !== 'confirmed' ||
        ancestor.reason !== null ||
        ancestor.group_id !== cursor.group_id
      ) {
        invalidAncestor = true;
        break;
      }
      cursor = ancestor;
    }
    if (!cursor && !invalidAncestor)
      attachmentParents.set(action.id, parent.id);
  }
  const renderAttachments = (
    parent: ActionStep,
    ancestors = new Set<string>(),
  ): ReactNode => {
    if (ancestors.has(parent.id)) return null;
    const children = actions.filter(
      (action) => attachmentParents.get(action.id) === parent.id,
    );
    if (!children.length) return null;
    const nextAncestors = new Set([...ancestors, parent.id]);
    return (
      <div
        className="attached-actions"
        role="group"
        aria-label={`Details for ${parent.title}`}
      >
        <span className="attachment-label">At this stage</span>
        <ul>
          {children.map((child) => (
            <li key={child.id}>
              <InstructionStep action={child} context={context}>
                {renderAttachments(child, nextAncestors)}
              </InstructionStep>
            </li>
          ))}
        </ul>
      </div>
    );
  };
  const groupedActions = groups
    .map((group) => ({
      group,
      actions: actions.filter((action) => action.group_id === group.id),
    }))
    .filter((entry) => entry.actions.length > 0);
  const ungrouped = actions.filter(
    (action) =>
      !action.group_id || !groups.some((group) => group.id === action.group_id),
  );
  const sections: { group: ActionGroup | null; actions: ActionStep[] }[] = [
    ...groupedActions,
  ];
  if (ungrouped.length) sections.push({ group: null, actions: ungrouped });
  return (
    <div className="flow-section" role="group" aria-label="Instructions">
      {sections.map(({ group, actions: groupActions }, groupIndex) => {
        const safeActions = confirmed(groupActions).filter(
          (action) => !attachmentParents.has(action.id),
        );
        const invalidAttachment = groupActions.some(
          (action) =>
            action.attach_to_action_id !== null &&
            !attachmentParents.has(action.id),
        );
        const incomplete =
          confirmed(groupActions).length !== groupActions.length ||
          invalidAttachment;
        const sequential = group?.relationship === 'sequence' && !incomplete;
        const hasBranches = safeActions.some(
          (action) =>
            action.participation === 'optional' ||
            action.participation === 'conditional',
        );
        const conditionalActions = groupActions.filter(
          (action) =>
            action.certainty === 'confirmed' &&
            action.participation === 'conditional',
        );
        const sharedCondition =
          conditionalActions.length > 1 &&
          conditionalActions[0].condition &&
          conditionalActions.every(
            (action) =>
              action.condition &&
              samePresentationText(
                action.condition,
                conditionalActions[0].condition!,
              ),
          )
            ? conditionalActions[0].condition
            : null;
        const conditionId = sharedCondition
          ? `${flowId}-condition-${groupIndex}`
          : undefined;
        const List = sequential && !hasBranches ? 'ol' : 'ul';
        const GroupIcon =
          group?.relationship === 'sequence' ? ListChecks : LayoutGrid;
        return (
          <section
            className="action-group"
            key={group ? `group:${group.id}` : 'ungrouped'}
            data-group-id={group?.id || ''}
            data-relationship={group?.relationship || 'unspecified'}
            aria-label={group?.title || 'Actions'}
          >
            <div className="action-group-heading">
              <GroupIcon size={23} aria-hidden="true" />
              <h3>
                {group?.title || (groups.length ? 'Other actions' : 'Actions')}
              </h3>
              {group?.relationship !== 'sequence' && group && (
                <span className="relationship-label">
                  {group.relationship === 'alternatives'
                    ? 'Choose an option'
                    : 'Separate actions'}
                </span>
              )}
            </div>
            {sharedCondition && (
              <p className="shared-condition" id={conditionId}>
                <CircleAlert size={16} aria-hidden="true" />
                <span>
                  <strong>Conditional steps: </strong>
                  {sharedCondition}
                </span>
              </p>
            )}
            {incomplete && (
              <p className="sequence-warning">
                <CircleAlert size={18} aria-hidden="true" />
                {group?.relationship === 'sequence'
                  ? 'Sequence needs review. Check unclear steps in the original.'
                  : 'Unclear actions. Check the original.'}
              </p>
            )}
            {!group && <p className="group-caption">Order unconfirmed.</p>}
            {!safeActions.length ? (
              <EmptyInstructions />
            ) : (
              <List
                className={`instruction-flow ${sequential ? 'sequence-flow' : 'unconnected-flow'}`}
              >
                {safeActions.map((action, index) => {
                  const branch =
                    action.participation === 'optional' ||
                    action.participation === 'conditional';
                  const next = safeActions[index + 1];
                  const nextBranch =
                    next &&
                    (next.participation === 'optional' ||
                      next.participation === 'conditional');
                  return (
                    <li
                      key={action.id}
                      className={branch ? 'branch-item' : undefined}
                      data-connects-next={
                        sequential && next && !branch && !nextBranch
                          ? 'true'
                          : undefined
                      }
                    >
                      {group?.relationship === 'alternatives' && index > 0 && (
                        <span className="alternative-marker">OR</span>
                      )}
                      <InstructionStep
                        action={action}
                        position={sequential && !branch ? index + 1 : undefined}
                        context={context}
                        conditionShownAt={
                          action.participation === 'conditional'
                            ? conditionId
                            : undefined
                        }
                      >
                        {renderAttachments(action)}
                      </InstructionStep>
                      {sequential && next && !branch && !nextBranch && (
                        <span className="step-arrow" aria-hidden="true">
                          <ArrowRight className="desktop-arrow" size={20} />
                          <ArrowDown className="mobile-arrow" size={20} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </List>
            )}
          </section>
        );
      })}
    </div>
  );
}

function EmptyInstructions() {
  return <p className="empty-instructions">No confirmed actions found.</p>;
}

function ReviewFacts({
  items,
  title,
  factIdPrefix,
}: {
  factIdPrefix?: string;
  items: Array<
    Pick<Fact, 'id' | 'text' | 'source_quote' | 'certainty' | 'reason'> & {
      label?: string;
    }
  >;
  title: string;
}) {
  const uncertainItems = items.filter((item) => item.certainty === 'uncertain');
  if (!uncertainItems.length) return null;
  return (
    <aside className="fact-review" aria-label={title}>
      <h3>
        <CircleAlert size={19} aria-hidden="true" />
        {title}
      </h3>
      <ul>
        {uncertainItems.map((item, index) => (
          <li key={index} id={factId(factIdPrefix, item.id)}>
            <p>
              {item.label && <strong>{item.label}: </strong>}
              {item.text}
              <span className="uncertain-tag">Unconfirmed</span>
            </p>
            <p className="review-reason">
              {item.reason ||
                'This information could not be read confidently. Check the original.'}
            </p>
            <SourceCheck
              label={item.label || item.text}
              text={item.text}
              quotes={[item.source_quote]}
            />
          </li>
        ))}
      </ul>
    </aside>
  );
}

function InformationCard({
  title,
  icon: Icon,
  className = '',
  children,
}: {
  title: string;
  icon: LucideIcon;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`information-card ${className}`}>
      <h3>
        <span className="card-icon">
          <Icon size={21} aria-hidden="true" />
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Facts({
  items,
  icon: Icon = Info,
  section,
  factIdPrefix,
}: {
  items: Fact[];
  icon?: LucideIcon;
  section?: string;
  factIdPrefix?: string;
}) {
  return (
    <ul className="fact-list">
      {items.map(
        (item) =>
          item.certainty === 'confirmed' && (
            <li
              className="fact-tile"
              id={section ? factId(factIdPrefix, item.id) : undefined}
              key={item.id}
            >
              <Icon size={22} aria-hidden="true" />
              <div className="fact-body">
                {item.stage && (
                  <>
                    <span className="stage-label">{item.stage}</span>{' '}
                  </>
                )}
                <StructuredFact fact={item} />
                <SourceCheck
                  label={item.text}
                  text={item.text}
                  quotes={[item.source_quote]}
                />
              </div>
            </li>
          ),
      )}
    </ul>
  );
}

export function DeadlineCard({
  items,
  factIdPrefix,
}: {
  items: Deadline[];
  factIdPrefix?: string;
}) {
  const safeItems = confirmed(items).sort(
    (first, second) =>
      Number(second.importance === 'critical') -
      Number(first.importance === 'critical'),
  );
  if (!safeItems.length) return null;
  return (
    <InformationCard
      title="Deadlines & dates"
      icon={CalendarDays}
      className="deadline-card"
    >
      {safeItems.map((item) => (
        <div
          className={`deadline-item ${item.importance === 'critical' ? 'deadline-critical' : ''}`}
          key={item.id}
          id={factId(factIdPrefix, item.id)}
        >
          <span>{item.label}</span>
          <div className="deadline-body">
            <CalendarVisual calendar={item.calendar} />
            <p>{item.display_text}</p>
          </div>
          {item.importance === 'critical' && (
            <span className="critical-label">
              <CircleAlert size={15} aria-hidden="true" />
              Important
            </span>
          )}
          <SourceCheck
            label={item.label}
            text={item.display_text}
            quotes={[item.source_quote]}
          />
        </div>
      ))}
    </InformationCard>
  );
}

export function EligibilityCard({
  items,
  factIdPrefix,
}: {
  items: Fact[];
  factIdPrefix?: string;
}) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard title="Audience & eligibility" icon={Users}>
      <Facts
        items={items}
        icon={Users}
        section="eligibility"
        factIdPrefix={factIdPrefix}
      />
    </InformationCard>
  ) : null;
}

export function LocationCard({
  items,
  factIdPrefix,
}: {
  items: Location[];
  factIdPrefix?: string;
}) {
  const safeItems = confirmed(items);
  if (!safeItems.length) return null;
  return (
    <InformationCard title="Locations" icon={MapPin} className="location-card">
      <dl className="location-list">
        {safeItems.map((item) => (
          <div
            className="location-tile"
            key={item.id}
            id={factId(factIdPrefix, item.id)}
          >
            <dt>
              <MapPin size={22} aria-hidden="true" />
              {item.label}
            </dt>
            <dd>
              <NumericText text={item.text} />
              <SourceCheck
                label={item.label}
                text={item.text}
                quotes={[item.source_quote]}
              />
            </dd>
          </div>
        ))}
      </dl>
    </InformationCard>
  );
}

export function RequirementCard({
  items,
  factIdPrefix,
}: {
  items: Fact[];
  factIdPrefix?: string;
}) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard title="Requirements" icon={ClipboardList}>
      <Facts
        items={items}
        icon={ClipboardList}
        section="requirements"
        factIdPrefix={factIdPrefix}
      />
    </InformationCard>
  ) : null;
}

export function DocumentChecklist({
  items,
  factIdPrefix,
  checkedIds,
  onCheckedIdsChange,
  progressDisabled = false,
}: {
  items: Fact[];
  factIdPrefix?: string;
  checkedIds?: string[];
  onCheckedIdsChange?: (ids: string[]) => void;
  progressDisabled?: boolean;
}) {
  const safeItems = confirmed(items);
  const [localChecked, setLocalChecked] = useState<string[]>([]);
  const checked = new Set(checkedIds ?? localChecked);
  const id = useId();
  if (!safeItems.length) return null;
  const toggle = (documentId: string) => {
    const next = new Set(checked);
    if (next.has(documentId)) next.delete(documentId);
    else next.add(documentId);
    const ids = [...next];
    if (checkedIds === undefined) setLocalChecked(ids);
    onCheckedIdsChange?.(ids);
  };
  return (
    <InformationCard title="Documents to prepare" icon={FileText}>
      <ul className="document-checklist">
        {safeItems.map((item, index) => (
          <li key={item.id} id={factId(factIdPrefix, item.id)}>
            <input
              id={`${id}-${index}`}
              type="checkbox"
              checked={checked.has(item.id)}
              disabled={progressDisabled}
              onChange={() => toggle(item.id)}
            />
            <label htmlFor={`${id}-${index}`}>
              {item.stage && (
                <>
                  <span className="stage-label">{item.stage}</span>{' '}
                </>
              )}
              <NumericText text={item.text} />
            </label>
            <SourceCheck
              label={item.text}
              text={item.text}
              quotes={[item.source_quote]}
            />
          </li>
        ))}
      </ul>
    </InformationCard>
  );
}

export function BenefitCard({
  items,
  factIdPrefix,
}: {
  items: Fact[];
  factIdPrefix?: string;
}) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard
      title="Benefits & support"
      icon={GraduationCap}
      className="benefit-card"
    >
      <Facts
        items={items}
        icon={Wallet}
        section="benefits"
        factIdPrefix={factIdPrefix}
      />
    </InformationCard>
  ) : null;
}

export function WarningCard({
  items,
  factIdPrefix,
}: {
  items: Fact[];
  factIdPrefix?: string;
}) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard
      title="Before you proceed"
      icon={CircleAlert}
      className="warning-card"
    >
      <Facts
        items={items}
        icon={CircleAlert}
        section="warnings"
        factIdPrefix={factIdPrefix}
      />
    </InformationCard>
  ) : null;
}

export function ContactCard({
  contact,
  factIdPrefix,
}: {
  contact: Analysis['contact'];
  factIdPrefix?: string;
}) {
  const entries = (
    Object.entries(contact) as [keyof Analysis['contact'], Fact | null][]
  ).filter(([, fact]) => fact?.certainty === 'confirmed');
  if (!entries.length) return null;
  const contactIcons = {
    department: Users,
    phone: Phone,
    email: Mail,
    website: ExternalLink,
    method: MessageCircle,
  };
  return (
    <InformationCard title="Contact" icon={Mail}>
      <dl className="contact-list">
        {entries.map(([kind, fact]) => {
          if (!fact) return null;
          const Icon = contactIcons[kind];
          const href = safeContactLink(kind, fact.text);
          const caption = kind === 'method' ? 'Questions / support' : kind;
          return (
            <div key={kind} id={factId(factIdPrefix, fact.id)}>
              <dt>
                <Icon size={16} aria-hidden="true" />
                <span>{caption}</span>
                <SourceCheck
                  label={caption}
                  text={fact.text}
                  quotes={[fact.source_quote]}
                />
              </dt>
              <dd>
                {href ? (
                  <a
                    href={href}
                    {...(kind === 'website'
                      ? { target: '_blank', rel: 'noopener noreferrer' }
                      : {})}
                  >
                    {fact.text}
                  </a>
                ) : (
                  fact.text
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </InformationCard>
  );
}

export function UncertaintyNotice({
  analysis,
  id,
  needsCheck = false,
  compact = false,
}: {
  analysis: Analysis;
  id?: string;
  needsCheck?: boolean;
  compact?: boolean;
}) {
  if (!analysis.uncertainties.length && !needsCheck) return null;
  if (compact)
    return (
      <aside
        className="uncertainty-notice compact-uncertainty"
        aria-label="Details needing review"
        id={id}
      >
        <details>
          <summary>
            <CircleAlert size={22} aria-hidden="true" />
            {analysis.uncertainties.length || 'Some'} details need checking
          </summary>
          <UncertaintyNotice analysis={analysis} needsCheck={needsCheck} />
        </details>
      </aside>
    );
  return (
    <aside className="uncertainty-notice" aria-label="Uncertainties" id={id}>
      <CircleAlert size={24} aria-hidden="true" />
      <div>
        <h3>Check these details</h3>
        <p>
          Check uncertain readings and importance judgments against the original
          notice.
        </p>
        <ul>
          {analysis.uncertainties.length === 0 && (
            <li>
              Some readings or their importance need review. Use the source
              controls to check the original.
            </li>
          )}
          {analysis.uncertainties.map((item, index) => (
            <li key={index}>
              <strong>{item.field}: </strong>
              {item.reason}
              {item.source_quote && (
                <blockquote lang={analysis.language.detected || undefined}>
                  {item.source_quote}
                </blockquote>
              )}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

function ExtractedFact({
  label,
  fact,
}: {
  label?: string;
  fact: Pick<Fact, 'text' | 'source_quote' | 'certainty' | 'reason'>;
}) {
  return (
    <div
      className={`extracted-fact ${fact.certainty === 'uncertain' ? 'uncertain-fact' : ''}`}
    >
      <p>
        {label && <strong>{label}: </strong>}
        {fact.text}
        {fact.certainty === 'uncertain' && (
          <span className="uncertain-tag">Needs review</span>
        )}
      </p>
      {fact.reason && <p className="extracted-reason">{fact.reason}</p>}
      <blockquote>{fact.source_quote}</blockquote>
    </div>
  );
}

export function ExtractedInformation({
  analysis,
  factIdPrefix,
}: {
  analysis: Analysis;
  factIdPrefix?: string;
}) {
  const factGroups: [string, Fact[]][] = [
    ['Eligibility', analysis.eligibility],
    ['Requirements', analysis.requirements],
    ['Required documents', analysis.documents_required],
    ['Benefits & support', analysis.benefits],
    ['Warnings', analysis.warnings],
    ['Additional information', analysis.additional_information],
  ];
  const factsById = new Map(
    [
      ...factGroups.flatMap(([, items]) => items),
      ...analysis.deadlines,
      ...analysis.locations,
      ...analysis.extracted_information,
      ...Object.values(analysis.contact).filter((item) => item !== null),
    ].map((item) => [item.id, item]),
  );
  return (
    <details className="transparency-details">
      <summary>
        <FileText size={20} aria-hidden="true" />
        <span>
          View extracted information
          <small>English details and source text</small>
        </span>
        <span className="expand-symbol" aria-hidden="true">
          +
        </span>
      </summary>
      <div className="extracted-content">
        <h3>Document information</h3>
        <dl className="metadata-list">
          <div>
            <dt>English title</dt>
            <dd>{analysis.document.title_english}</dd>
          </div>
          {analysis.document.title_original && (
            <div>
              <dt>Original title</dt>
              <dd lang={analysis.language.detected || undefined}>
                {analysis.document.title_original}
              </dd>
            </div>
          )}
          {analysis.document.organization && (
            <div>
              <dt>Organization</dt>
              <dd>{analysis.document.organization}</dd>
            </div>
          )}
          <div>
            <dt>Type</dt>
            <dd>{analysis.document.document_type}</dd>
          </div>
          <div>
            <dt>Detected language</dt>
            <dd>{analysis.language.detected || 'Uncertain'}</dd>
          </div>
        </dl>
        {analysis.summary && (
          <>
            <h3>Overview</h3>
            <p>{analysis.summary}</p>
          </>
        )}
        {analysis.priority_signals.length > 0 && (
          <section>
            <h3>Evidence used for importance</h3>
            {analysis.priority_signals.map((signal, index) => (
              <ExtractedFact
                key={index}
                label={signal.kind.replaceAll('_', ' ')}
                fact={{
                  text: [
                    ...signal.action_ids.map(
                      (id) =>
                        analysis.action_flow.find((action) => action.id === id)
                          ?.title || 'Unavailable action',
                    ),
                    ...signal.fact_ids.map((id) => {
                      const target = factsById.get(id);
                      return target
                        ? 'display_text' in target
                          ? target.display_text
                          : target.text
                        : 'Unavailable detail';
                    }),
                  ].join('; '),
                  source_quote: signal.source_quote,
                  certainty: signal.certainty,
                  reason: signal.reason,
                }}
              />
            ))}
          </section>
        )}
        {!!analysis.action_flow.length && (
          <>
            <h3>Actions from the source</h3>
            {!!analysis.action_groups.length && (
              <dl className="metadata-list">
                {analysis.action_groups.map((group) => (
                  <div key={group.id}>
                    <dt>{group.title}</dt>
                    <dd>
                      {group.relationship === 'sequence'
                        ? 'Steps in a sequence'
                        : group.relationship === 'alternatives'
                          ? 'Alternative actions'
                          : 'Independent actions'}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {analysis.action_flow.map((item) => {
              const group = analysis.action_groups.find(
                (entry) => entry.id === item.group_id,
              );
              return (
                <div
                  key={item.id}
                  id={
                    item.certainty === 'uncertain' && factIdPrefix
                      ? `${factIdPrefix}-action-${item.id}`
                      : undefined
                  }
                >
                  <ExtractedFact
                    label={`${group ? `${group.title}: ` : ''}${item.title}`}
                    fact={{
                      text: [
                        item.instruction,
                        ...(item.stage ? [`Stage: ${item.stage}`] : []),
                        ...(item.condition
                          ? [`Condition: ${item.condition}`]
                          : []),
                        ...(item.attach_to_action_id
                          ? [
                              `Attached to: ${analysis.action_flow.find((action) => action.id === item.attach_to_action_id)?.title || 'Unavailable'}`,
                            ]
                          : []),
                      ].join('\n'),
                      source_quote: [
                        ...new Set([
                          ...item.source_quotes,
                          ...(item.attachment_source_quote
                            ? [item.attachment_source_quote]
                            : []),
                        ]),
                      ].join('\n'),
                      certainty: item.certainty,
                      reason: item.reason,
                    }}
                  />
                </div>
              );
            })}
          </>
        )}
        {!!analysis.deadlines.length && (
          <>
            <h3>Deadlines & dates</h3>
            {analysis.deadlines.map((item, index) => (
              <div key={index}>
                <ExtractedFact
                  label={item.label}
                  fact={{
                    text: item.display_text,
                    source_quote: item.source_quote,
                    certainty: item.certainty,
                    reason: item.reason,
                  }}
                />
                {item.calendar.kind !== 'unknown' && (
                  <p className="date-metadata">
                    Date type: {item.calendar.kind}
                    {item.calendar.tentative && ' · Tentative'}
                    {item.calendar.time_text && ` · ${item.calendar.time_text}`}
                  </p>
                )}
              </div>
            ))}
          </>
        )}
        {!!analysis.action_links.length && (
          <section>
            <h3>Details connected to actions</h3>
            {analysis.action_links.map((link, index) => {
              const action = analysis.action_flow.find(
                (item) => item.id === link.action_id,
              );
              const target = getLinkedFact(analysis, link);
              const needsReview =
                link.certainty !== 'confirmed' ||
                action?.certainty !== 'confirmed' ||
                target?.certainty !== 'confirmed';
              const text = target
                ? 'display_text' in target
                  ? target.display_text
                  : target.text
                : 'Unavailable';
              return (
                <ExtractedFact
                  key={index}
                  label={`${action?.title || 'Action'} · ${sectionLabels[link.section].label}`}
                  fact={{
                    text,
                    source_quote: link.source_quote,
                    certainty: needsReview ? 'uncertain' : 'confirmed',
                    reason:
                      link.reason ||
                      (needsReview
                        ? 'The linked action or detail needs review.'
                        : null),
                  }}
                />
              );
            })}
          </section>
        )}
        {!!analysis.locations.length && (
          <section>
            <h3>Locations</h3>
            {analysis.locations.map((item, index) => (
              <ExtractedFact key={index} label={item.label} fact={item} />
            ))}
          </section>
        )}
        {factGroups.map(([label, items]) =>
          items.length ? (
            <section key={label}>
              <h3>{label}</h3>
              {items.map((fact, index) => (
                <ExtractedFact key={index} fact={fact} />
              ))}
            </section>
          ) : null,
        )}
        {Object.values(analysis.contact).some(Boolean) && (
          <section>
            <h3>Contact</h3>
            {Object.entries(analysis.contact).map(([label, fact]) =>
              fact ? (
                <ExtractedFact key={label} label={label} fact={fact} />
              ) : null,
            )}
          </section>
        )}
        {!!analysis.extracted_information.length && (
          <section>
            <h3>Other extracted details</h3>
            {analysis.extracted_information.map((item, index) => (
              <ExtractedFact key={index} label={item.label} fact={item} />
            ))}
          </section>
        )}
        <h3>Image quality</h3>
        <p>{analysis.quality.assessment}</p>
        {!!analysis.quality.issues.length && (
          <ul>
            {analysis.quality.issues.map((issue, index) => (
              <li key={index}>{issue}</li>
            ))}
          </ul>
        )}
        {!!analysis.uncertainties.length && (
          <section>
            <h3>Uncertainties</h3>
            {analysis.uncertainties.length === 0 && (
              <li>
                Some readings or their importance need review. Use the source
                controls to check the original.
              </li>
            )}
            {analysis.uncertainties.map((item, index) => (
              <div className="extracted-fact uncertain-fact" key={index}>
                <p>
                  <strong>{item.field}: </strong>
                  {item.reason}
                </p>
                {item.source_quote && (
                  <blockquote>{item.source_quote}</blockquote>
                )}
              </div>
            ))}
          </section>
        )}
      </div>
    </details>
  );
}

export function DebugPanel({ result }: { result: AnalysisResult }) {
  const info = result.debug;
  const unavailable = 'Unavailable';
  return (
    <details className="debug-details">
      <summary>Developer details</summary>
      <dl>
        <div>
          <dt>Model</dt>
          <dd>{info?.model || unavailable}</dd>
        </div>
        <div>
          <dt>Returned model</dt>
          <dd>{info?.returned_model || unavailable}</dd>
        </div>
        <div>
          <dt>Service tier</dt>
          <dd>{info?.service_tier || unavailable}</dd>
        </div>
        <div>
          <dt>Reasoning effort</dt>
          <dd>{info?.reasoning_effort || unavailable}</dd>
        </div>
        <div>
          <dt>Processing time</dt>
          <dd>
            {info
              ? `${(info.duration_ms / 1000).toFixed(2)} seconds`
              : unavailable}
          </dd>
        </div>
        <div>
          <dt>Input tokens</dt>
          <dd>{info?.input_tokens?.toLocaleString() ?? unavailable}</dd>
        </div>
        <div>
          <dt>Cached input tokens</dt>
          <dd>{info?.cached_input_tokens?.toLocaleString() ?? unavailable}</dd>
        </div>
        <div>
          <dt>Output tokens</dt>
          <dd>{info?.output_tokens?.toLocaleString() ?? unavailable}</dd>
        </div>
        <div>
          <dt>Reasoning tokens (included in output)</dt>
          <dd>{info?.reasoning_tokens?.toLocaleString() ?? unavailable}</dd>
        </div>
        <div>
          <dt>Cache write tokens</dt>
          <dd>{info?.cache_write_tokens?.toLocaleString() ?? unavailable}</dd>
        </div>
        <div>
          <dt>Instruction version</dt>
          <dd>{info?.prompt_version || unavailable}</dd>
        </div>
        <div>
          <dt>Schema version</dt>
          <dd>{info?.schema_version || unavailable}</dd>
        </div>
        <div>
          <dt>Estimated API cost</dt>
          <dd>
            {result.synthetic
              ? '$0.00 (synthetic demo)'
              : info?.estimated_cost_usd == null
                ? 'Unavailable — configure model pricing and usage'
                : `$${info.estimated_cost_usd.toFixed(6)}`}
          </dd>
        </div>
        <div>
          <dt>Schema validation</dt>
          <dd>{info?.schema_validation || 'Valid (client validation)'}</dd>
        </div>
        <div>
          <dt>Any uncertainty detected</dt>
          <dd>
            {result.analysis.uncertainties.length
              ? 'Yes'
              : 'No reported uncertainties'}
          </dd>
        </div>
      </dl>
    </details>
  );
}

function DetailSection({
  title,
  count,
  children,
  className = '',
  onOpen,
}: {
  title: string;
  count: number;
  children: ReactNode;
  className?: string;
  onOpen?: () => void;
}) {
  if (!count) return null;
  return (
    <details
      className={`notice-details ${className}`}
      onToggle={(event) => {
        if (event.currentTarget.open) onOpen?.();
      }}
    >
      <summary>
        <span>{title}</span>
        <span className="detail-count">{count}</span>
      </summary>
      <div className="notice-details-content">{children}</div>
    </details>
  );
}

function classificationEntries(analysis: Analysis, prefix: string) {
  return [
    ...analysis.action_flow.map((item) => ({
      key: `action:${item.id}`,
      label: item.title,
      target: `${prefix}-action-${item.id}`,
    })),
    ...analysis.deadlines.map((item) => ({
      key: `fact:${item.id}`,
      label: `${item.label}: ${item.display_text}`,
      target: factId(prefix, item.id),
    })),
    ...[
      ...analysis.locations,
      ...analysis.eligibility,
      ...analysis.requirements,
      ...analysis.documents_required,
      ...analysis.benefits,
      ...analysis.warnings,
      ...analysis.additional_information,
      ...analysis.extracted_information,
      ...Object.values(analysis.contact).filter((item) => item !== null),
    ].map((item) => ({
      key: `fact:${item.id}`,
      label: item.text,
      target: factId(prefix, item.id),
    })),
  ];
}

function ClassificationDetails({
  entries,
  assessment,
  onSelect,
}: {
  entries: ReturnType<typeof classificationEntries>;
  assessment: NoticePriority;
  onSelect: (id: string) => void;
}) {
  const groups = new Map<string, typeof entries>();
  for (const entry of entries) {
    const decision = assessment.items[entry.key];
    const key = `${decision.level}:${decision.rule}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return (
    <details className="notice-details classification-details">
      <summary>Why these levels?</summary>
      <div className="notice-details-content">
        <p>{assessment.explanation}</p>
        <p className="classification-scope">
          {assessment.personalized
            ? 'The overall level uses your confirmed preferences. Detail badges describe importance stated in the source.'
            : 'Based on the notice. Your eligibility has not been checked.'}
        </p>
        {priorityLevels.map((level) => {
          const matches = [...groups.values()].filter(
            (group) => assessment.items[group[0].key].level === level,
          );
          if (!matches.length) return null;
          return (
            <section
              key={level}
              data-priority={level}
              className={`classification-level importance-${level}`}
              aria-label={`${priorityLabels[level]} classifications`}
            >
              <h3>
                <ImportanceBadge level={level} />
              </h3>
              {matches.map((group) => {
                const decision = assessment.items[group[0].key];
                return (
                  <div
                    key={decision.rule}
                    className="classification-reason"
                    data-rule={decision.rule}
                  >
                    <p>{decision.explanation}</p>
                    {decision.needsCheck && (
                      <span className="uncertain-tag">Needs check</span>
                    )}
                    <ul>
                      {group.map((entry) => (
                        <li key={entry.key} data-decision-key={entry.key}>
                          <button
                            type="button"
                            onClick={() => onSelect(entry.target!)}
                          >
                            {entry.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </details>
  );
}

export function InstructionResult({
  result,
  initialSection,
  posterPriority,
  debugEnabled,
  originalUrl,
  checkedDocumentIds,
  onDocumentProgressChange,
  documentProgressDisabled = false,
  profile,
  feedbackEntries = [],
  onFeedback,
  onSimilarFeedback,
  onEditProfile,
  profileError = null,
}: {
  result: AnalysisResult;
  initialSection?: OverviewSection;
  posterPriority?: PosterPriority;
  debugEnabled: boolean;
  originalUrl?: string;
  checkedDocumentIds?: string[];
  onDocumentProgressChange?: (ids: string[]) => void;
  documentProgressDisabled?: boolean;
  profile?: UserProfile;
  feedbackEntries?: ProfileStore['feedback'];
  onFeedback?: (key: string, value: Feedback | null) => void;
  onSimilarFeedback?: (
    category: Category,
    preference: 'priority' | 'avoid',
  ) => void;
  onEditProfile?: () => void;
  profileError?: string | null;
}) {
  const { analysis } = result;
  const factIdPrefix = useId();
  const reviewId = useId();
  const root = useRef<HTMLDivElement>(null);
  const summaryBlock = useRef<HTMLElement>(null);
  const pinnedSummary = useRef<HTMLElement>(null);
  const pinnedHeight = useRef(0);
  const [summaryPinned, setSummaryPinned] = useState(false);
  const [source, setSource] = useState<SourceSelection | null>(null);
  const identity = useNoticeFeedbackKey(analysis, Boolean(onFeedback));
  const feedback = identity.key
    ? feedbackEntries.find((entry) => entry.key === identity.key)?.value
    : undefined;
  const detailedAssessment = classifyNotice(analysis, profile, feedback);
  const assessment = posterPriority
    ? {
        ...detailedAssessment,
        ...posterPriority.decision,
        needsCheck:
          detailedAssessment.needsCheck || posterPriority.decision.needsCheck,
      }
    : detailedAssessment;
  const noticeStatus = posterPriority?.status ?? assessment.level;
  const entries = classificationEntries(analysis, factIdPrefix);
  const sourceHighlights = posterPriority
    ? entries.filter(({ key }) =>
        ['stated-obligation', 'stated-change'].includes(
          assessment.items[key].rule,
        ),
      )
    : [];
  const showHighlights =
    !assessment.personalized || assessment.level !== 'skippable';
  const plan = createDisplayPlan(analysis);
  const primaryDate = analysis.deadlines.find(
    (item) => item.id === plan.primaryDateId,
  );
  const primaryBenefit = analysis.benefits.find(
    (item) => item.id === plan.primaryBenefitId,
  );
  const nextAction = analysis.action_flow.find(
    (item) => item.id === plan.nextActionId,
  );
  const hasEvidence = (item: Fact) =>
    item.certainty === 'confirmed' &&
    item.reason === null &&
    Boolean(item.source_quote.trim());
  const eligibility = analysis.eligibility.find(hasEvidence);
  const requirement = analysis.requirements.find(
    (item) =>
      hasEvidence(item) &&
      !sourceHighlights.some(({ key }) => key === `fact:${item.id}`),
  );
  const now = new Date();
  const timings = analysis.deadlines.map((item) => ({
    item,
    ...detailDateStatus(item, now),
  }));
  const primaryTiming = timings.find(({ item }) => item === primaryDate);
  const applicationDates = timings.filter(({ application }) => application);
  const showEligibility =
    analysis.eligibility.length > 0 || applicationDates.length > 0;
  const applicationsClosed =
    applicationDates.length > 0 &&
    applicationDates.every(({ state }) => state === 'past');
  const applicationsUpcoming =
    applicationDates.length > 0 &&
    applicationDates.every(
      ({ state }) => state === 'upcoming' || state === 'past',
    ) &&
    !applicationsClosed;
  const dateStatus =
    primaryDate && primaryTiming
      ? detailDateLabel(
          primaryDate,
          primaryTiming,
          applicationsClosed && primaryTiming.application,
        )
      : null;
  const actionableStep =
    applicationsClosed || applicationsUpcoming ? undefined : nextAction;
  const isBackground = (item: Fact) =>
    assessment.items[`fact:${item.id}`].level === 'skippable';
  const supporting = [
    ...analysis.additional_information,
    ...analysis.extracted_information,
  ];
  const background = supporting.filter(isBackground);
  const other = supporting.filter((item) => !isBackground(item));
  const contact = Object.values(analysis.contact).filter(
    (item) => item !== null,
  );
  const applicationCount = analysis.action_flow.length + contact.length;
  const applicationLink = `#${factIdPrefix}-application`;
  const requirementsLink = `#${factIdPrefix}-requirements`;
  const requirementsCount =
    analysis.eligibility.length +
    analysis.requirements.length +
    analysis.documents_required.length;
  const review = (items: Array<Fact | Deadline | Location>) => (
    <ReviewFacts
      title="Details to check"
      factIdPrefix={factIdPrefix}
      items={items.map((item) =>
        'display_text' in item ? { ...item, text: item.display_text } : item,
      )}
    />
  );
  const openTarget = useCallback((id: string) => {
    const target = document.getElementById(id);
    if (!target || !root.current?.contains(target)) return;
    let parent = target.parentElement;
    while (parent && parent !== root.current) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
      parent = parent.parentElement;
    }
    const insideSummary = summaryBlock.current?.contains(target);
    if (insideSummary) {
      setSummaryPinned(false);
      summaryBlock.current?.scrollIntoView?.({ block: 'start' });
    } else target.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }, []);
  const initialItem =
    initialSection === 'contact'
      ? Object.values(analysis.contact).find((item) => item !== null)
      : initialSection && initialSection !== 'context'
        ? analysis[initialSection][0]
        : null;
  const initialTarget =
    initialSection === 'context'
      ? `${factIdPrefix}-overview-heading`
      : initialItem
        ? initialSection === 'action_flow'
          ? `${factIdPrefix}-action-${initialItem.id}`
          : factId(factIdPrefix, initialItem.id)
        : null;
  useEffect(() => {
    if (!initialTarget) return;
    const frame = requestAnimationFrame(() => openTarget(initialTarget));
    return () => cancelAnimationFrame(frame);
  }, [initialTarget, openTarget]);
  const importantRule = Object.values(assessment.items).find(
    (item) => item.level === 'important',
  )?.rule;
  const compactReason =
    assessment.level === 'skippable'
      ? 'Background only; no action identified.'
      : assessment.level === 'potential'
        ? 'May be useful. Your eligibility is unconfirmed.'
        : importantRule === 'stated-obligation'
          ? 'A stated requirement for the audience named in this notice.'
          : importantRule === 'stated-change'
            ? 'A consequential change for people affected by this notice.'
            : 'A critical date or action if you take part.';
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const summary = summaryBlock.current?.getBoundingClientRect();
      const area = root.current?.getBoundingClientRect();
      setSummaryPinned(
        Boolean(
          summary?.height &&
          area &&
          summary.bottom <= 8 &&
          area.bottom > (pinnedHeight.current || 180) + 8,
        ),
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);
  useEffect(() => {
    if (!root.current || typeof ResizeObserver === 'undefined') return;
    const element = root.current;
    const update = () => {
      const bounds = element.getBoundingClientRect();
      if (!bounds.width) {
        setSummaryPinned(false);
        return;
      }
      element.style.setProperty(
        '--notice-summary-left',
        `${Math.max(8, bounds.left)}px`,
      );
      element.style.setProperty(
        '--notice-summary-width',
        `${Math.min(bounds.width, window.innerWidth - 16)}px`,
      );
      const height = pinnedSummary.current?.getBoundingClientRect().height;
      if (height) {
        pinnedHeight.current = height;
        element.style.setProperty(
          '--notice-summary-offset',
          `${height + 24}px`,
        );
      } else element.style.removeProperty('--notice-summary-offset');
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (pinnedSummary.current) observer.observe(pinnedSummary.current);
    // A centered result can move on resize without changing its own width.
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [summaryPinned]);
  return (
    <SourceContext.Provider value={setSource}>
      <div
        className="instruction-result"
        ref={root}
        onClick={(event) => {
          const link = (event.target as Element).closest<HTMLAnchorElement>(
            'a[href^="#"]',
          );
          if (link && event.currentTarget.contains(link)) {
            event.preventDefault();
            openTarget(link.hash.slice(1));
          }
        }}
      >
        {result.synthetic && (
          <div className="synthetic-notice">
            <Info size={16} aria-hidden="true" />
            Sample notice · Made for this demo.
          </div>
        )}
        <section
          ref={summaryBlock}
          className="notice-summary"
          aria-label="Notice summary"
        >
          <header className="result-heading">
            <h2 id={`${factIdPrefix}-overview-heading`}>
              {analysis.document.title_english}
            </h2>
          </header>
          {initialSection && !initialTarget && (
            <p className="inbox-check" role="status">
              The overview mentioned {initialSection.replace('_', ' ')}, but the
              full reading did not confirm a matching detail. Check the original
              image.
            </p>
          )}
          {showHighlights &&
            (showEligibility ||
              requirement ||
              primaryBenefit ||
              primaryDate ||
              actionableStep ||
              requirementsCount > 0 ||
              applicationCount > 0) && (
              <section className="decision-highlights" aria-label="At a glance">
                <dl className="decision-facts">
                  {showEligibility && (
                    <div>
                      <dt>Who qualifies</dt>
                      <dd>
                        {eligibility?.text ?? 'Eligibility needs checking'}
                      </dd>
                    </div>
                  )}
                  {requirement && (
                    <div>
                      <dt>Requirement</dt>
                      <dd>{requirement.text}</dd>
                    </div>
                  )}
                  {primaryBenefit && (
                    <div>
                      <dt>Benefit</dt>
                      <dd>
                        <a href={`#${factId(factIdPrefix, primaryBenefit.id)}`}>
                          {primaryBenefit.text}
                        </a>
                      </dd>
                    </div>
                  )}
                  {primaryDate && (
                    <div>
                      <dt>
                        {primaryDate.label}
                        {dateStatus && (
                          <span
                            className="decision-date-status"
                            data-past={primaryTiming?.state === 'past'}
                          >
                            {dateStatus}
                          </span>
                        )}
                      </dt>
                      <dd>
                        <a href={`#${factId(factIdPrefix, primaryDate.id)}`}>
                          {primaryDate.display_text}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
                {actionableStep && (
                  <a
                    className="next-action"
                    href={`#${factIdPrefix}-action-${actionableStep.id}`}
                  >
                    <ArrowRight size={18} aria-hidden="true" />
                    <span>
                      <small>
                        Next action
                        {actionableStep.participation === 'conditional'
                          ? ' · conditional'
                          : actionableStep.participation === 'optional'
                            ? ' · optional'
                            : ''}
                      </small>
                      <strong>{actionableStep.title}</strong>
                      {actionableStep.condition && (
                        <span>{actionableStep.condition}</span>
                      )}
                    </span>
                  </a>
                )}
                {(requirementsCount > 0 || applicationCount > 0) && (
                  <div className="decision-links">
                    {requirementsCount > 0 && (
                      <a href={requirementsLink}>Requirements & documents</a>
                    )}
                    {applicationCount > 0 && (
                      <a href={applicationLink}>Steps & contact</a>
                    )}
                  </div>
                )}
              </section>
            )}
          <div
            className={`notice-classification importance-${noticeStatus}`}
            role="note"
            aria-label="Notice importance"
          >
            <ImportanceBadge level={noticeStatus} />
            {assessment.needsCheck && (
              <span className="uncertain-tag">Needs check</span>
            )}
            <p className="classification-reason">
              {noticeStatus === 'expired'
                ? 'The application period or event has ended.'
                : posterPriority || assessment.personalized
                  ? assessment.explanation
                  : compactReason}
            </p>
            {Boolean(assessment.checks?.length) && (
              <details className="classification-checks">
                <summary>
                  Checks still needed ({assessment.checks!.length})
                </summary>
                <ul>
                  {assessment.checks!.map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
          {sourceHighlights.length > 0 && (
            <section
              className="decision-highlights"
              aria-label="Requirements and changes from the poster"
            >
              <dl className="decision-facts">
                {sourceHighlights.map(({ key, label, target }) => (
                  <div key={key}>
                    <dt>
                      {assessment.items[key].rule === 'stated-obligation'
                        ? 'Stated requirement'
                        : 'Change to check'}
                    </dt>
                    <dd>
                      <a href={`#${target}`}>{label}</a>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {onEditProfile && (
            <div className="profile-result-status">
              <span>
                {profile && hasPreferences(profile)
                  ? 'Profile priorities set'
                  : 'Profile priorities not set'}
              </span>
              <button
                className="text-button"
                type="button"
                onClick={onEditProfile}
              >
                {profile && hasPreferences(profile)
                  ? 'Edit priorities'
                  : 'Add priorities'}
              </button>
            </div>
          )}
        </section>
        {summaryPinned && (
          <section
            ref={pinnedSummary}
            className={`pinned-notice-summary importance-${noticeStatus}`}
            aria-label="Pinned notice summary"
          >
            <p className="pinned-summary-title">
              {analysis.document.title_english}
            </p>
            <ImportanceBadge level={noticeStatus} />
            {assessment.needsCheck && (
              <span className="uncertain-tag">Needs check</span>
            )}
            {showHighlights && (
              <ul className="pinned-summary-facts" aria-label="Summary facts">
                {primaryDate && (
                  <li>
                    <span className="summary-fact">
                      <CalendarDays size={17} aria-hidden="true" />
                      <span>
                        {dateStatus && <strong>{dateStatus} · </strong>}
                        {primaryDate.display_text}
                      </span>
                    </span>
                  </li>
                )}
                {primaryBenefit && (
                  <li>
                    <span className="summary-fact">
                      <Wallet size={17} aria-hidden="true" />
                      <span>{primaryBenefit.text}</span>
                    </span>
                  </li>
                )}
                {actionableStep ? (
                  <li>
                    <a href={`#${factIdPrefix}-action-${actionableStep.id}`}>
                      <ArrowRight size={17} aria-hidden="true" />
                      <span>Next: {actionableStep.title}</span>
                    </a>
                  </li>
                ) : applicationCount > 0 ? (
                  <li>
                    <a href={applicationLink}>
                      <ArrowRight size={17} aria-hidden="true" />
                      <span>Steps & contact</span>
                    </a>
                  </li>
                ) : null}
              </ul>
            )}
          </section>
        )}
        {analysis.warnings.length > 0 && (
          <DetailSection
            title="Before you proceed"
            count={analysis.warnings.length}
            className="warning-details"
          >
            <WarningCard
              items={analysis.warnings}
              factIdPrefix={factIdPrefix}
            />
            {review(analysis.warnings)}
          </DetailSection>
        )}
        <UncertaintyNotice
          analysis={analysis}
          id={reviewId}
          needsCheck={assessment.needsCheck}
          compact
        />
        <div className="notice-detail-sections">
          <DetailSection
            title="Check requirements"
            className="requirements-details"
            count={requirementsCount}
          >
            <span
              id={`${factIdPrefix}-requirements`}
              className="detail-anchor"
            />
            <EligibilityCard
              items={analysis.eligibility}
              factIdPrefix={factIdPrefix}
            />
            <RequirementCard
              items={analysis.requirements}
              factIdPrefix={factIdPrefix}
            />
            <DocumentChecklist
              key={JSON.stringify(analysis.documents_required)}
              items={analysis.documents_required}
              factIdPrefix={factIdPrefix}
              checkedIds={checkedDocumentIds}
              onCheckedIdsChange={onDocumentProgressChange}
              progressDisabled={documentProgressDisabled}
            />
            {review([
              ...analysis.eligibility,
              ...analysis.requirements,
              ...analysis.documents_required,
            ])}
          </DetailSection>
          <DetailSection
            title="View application steps & contact"
            className="application-details"
            onOpen={() => {
              const requirements =
                root.current?.querySelector<HTMLDetailsElement>(
                  '.requirements-details',
                );
              if (requirements) requirements.open = true;
            }}
            count={applicationCount}
          >
            <span id={applicationLink.slice(1)} className="detail-anchor" />
            {requirementsCount > 0 && (
              <a
                className="requirements-reminder"
                href={`#${factIdPrefix}-requirements`}
              >
                <ClipboardList size={18} aria-hidden="true" />
                Check requirements before applying
              </a>
            )}
            {analysis.action_flow.length > 0 && (
              <InstructionFlow
                actions={analysis.action_flow}
                groups={analysis.action_groups}
                context={{ analysis, factIdPrefix }}
              />
            )}
            <ContactCard
              contact={analysis.contact}
              factIdPrefix={factIdPrefix}
            />
            {review(contact)}
          </DetailSection>
          <DetailSection
            title="Dates & places"
            count={analysis.deadlines.length + analysis.locations.length}
          >
            <DeadlineCard
              items={analysis.deadlines}
              factIdPrefix={factIdPrefix}
            />
            <LocationCard
              items={analysis.locations}
              factIdPrefix={factIdPrefix}
            />
            {review([...analysis.deadlines, ...analysis.locations])}
          </DetailSection>
          <DetailSection
            title="Benefits & conditions"
            count={analysis.benefits.length}
          >
            <BenefitCard
              items={analysis.benefits}
              factIdPrefix={factIdPrefix}
            />
            {review(analysis.benefits)}
          </DetailSection>
          <DetailSection title="Other details" count={other.length}>
            <Facts
              items={other}
              section="additional_information"
              factIdPrefix={factIdPrefix}
            />
            {review(other)}
          </DetailSection>
          <DetailSection
            title="Background · Can be skipped"
            count={background.length}
            className="importance-skippable"
          >
            <Facts
              items={background}
              section="additional_information"
              factIdPrefix={factIdPrefix}
            />
          </DetailSection>
        </div>
        <ClassificationDetails
          entries={entries}
          assessment={assessment}
          onSelect={openTarget}
        />
        <ExtractedInformation analysis={analysis} factIdPrefix={factIdPrefix} />
        {onFeedback && onSimilarFeedback && onEditProfile && (
          <RelevanceFeedback
            key={identity.key ?? factIdPrefix}
            value={feedback}
            disabled={!identity.key}
            error={identity.error ?? profileError}
            onChange={(value) => {
              if (identity.key) onFeedback(identity.key, value);
            }}
            onSimilar={onSimilarFeedback}
            onSettings={onEditProfile}
            topics={[
              ...new Set(
                supportedRelevance(analysis)?.topics.map(
                  (topic) => topic.category,
                ) ?? [],
              ),
            ]}
          />
        )}
        {debugEnabled && <DebugPanel result={result} />}
        {source && (
          <SourceDialog
            key={`${source.label}-${source.text}`}
            selection={source}
            originalUrl={originalUrl}
            language={analysis.language.detected}
            onClose={() => setSource(null)}
          />
        )}
      </div>
    </SourceContext.Provider>
  );
}

export function PrivacyNote() {
  return (
    <p className="privacy-note">
      <Check size={14} aria-hidden="true" />
      Photos aren’t saved automatically.
    </p>
  );
}
