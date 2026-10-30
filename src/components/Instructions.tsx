import {
  createContext,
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
  type PriorityLevel,
  type PriorityDecision,
} from '../../shared/priority';
import { safeContactLink } from '../contact';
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

const priorityLabels: Record<PriorityLevel, string> = {
  important: 'Important',
  potential: 'Potentially important',
  skippable: 'Can be skipped',
};
const priorityIcons: Record<PriorityLevel, LucideIcon> = {
  important: CircleAlert,
  potential: Info,
  skippable: Check,
};
const priorityLevels: PriorityLevel[] = ['important', 'potential', 'skippable'];
const PriorityContext = createContext<Record<string, PriorityDecision> | null>(
  null,
);

function ImportanceBadge({ level }: { level: PriorityLevel }) {
  const Icon = priorityIcons[level];
  return (
    <span className={`importance-badge importance-${level}`}>
      <Icon size={16} aria-hidden="true" />
      {priorityLabels[level]}
    </span>
  );
}

function ClassificationReason({
  id,
  kind = 'fact',
}: {
  id: string;
  kind?: 'fact' | 'action';
}) {
  const decisions = useContext(PriorityContext);
  if (!decisions) return null;
  const decision = decisions[`${kind}:${id}`];
  return (
    <details className="classification-reason" data-rule={decision.rule}>
      <summary>
        <ImportanceBadge level={decision.level} />
        {decision.needsCheck && (
          <span className="uncertain-tag">Needs check</span>
        )}
        <span>Why?</span>
      </summary>
      <p>{decision.explanation}</p>
    </details>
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
      <ClassificationReason id={action.id} kind="action" />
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
}: {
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
          <li key={index}>
            <p>
              {item.label && <strong>{item.label}: </strong>}
              {item.text}
              <span className="uncertain-tag">Unconfirmed</span>
            </p>
            <p className="review-reason">
              {item.reason ||
                'This information could not be read confidently. Check the original.'}
            </p>
            <ClassificationReason id={item.id} />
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
                <ClassificationReason id={item.id} />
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
          <ClassificationReason id={item.id} />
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
              <ClassificationReason id={item.id} />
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
            <ClassificationReason id={item.id} />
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
                <ClassificationReason id={fact.id} />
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
}: {
  analysis: Analysis;
  id?: string;
  needsCheck?: boolean;
}) {
  if (!analysis.uncertainties.length && !needsCheck) return null;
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

export function ExtractedInformation({ analysis }: { analysis: Analysis }) {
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
            {analysis.action_flow.map((item, index) => {
              const group = analysis.action_groups.find(
                (entry) => entry.id === item.group_id,
              );
              return (
                <ExtractedFact
                  key={index}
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

export function InstructionResult({
  result,
  debugEnabled,
  originalUrl,
  checkedDocumentIds,
  onDocumentProgressChange,
  documentProgressDisabled = false,
}: {
  result: AnalysisResult;
  debugEnabled: boolean;
  originalUrl?: string;
  checkedDocumentIds?: string[];
  onDocumentProgressChange?: (ids: string[]) => void;
  documentProgressDisabled?: boolean;
}) {
  const { analysis } = result;
  const reviewId = useId();
  const factIdPrefix = useId();
  const [source, setSource] = useState<SourceSelection | null>(null);
  const assessment = classifyNotice(analysis);
  const levelFor = (id: string, kind: 'fact' | 'action' = 'fact') =>
    assessment.items[`${kind}:${id}`].level;
  const inLevel = <T extends { id: string }>(
    items: T[],
    level: PriorityLevel,
  ) => items.filter((item) => levelFor(item.id) === level);
  // Keep each supported process intact, without moving unrelated activities into
  // its priority group or connecting nonadjacent stages after filtering.
  const processes = analysis.action_groups.flatMap((group) => {
    const actions = analysis.action_flow.filter(
      (action) => action.group_id === group.id,
    );
    const level = priorityLevels.find((level) =>
      actions.some((action) => levelFor(action.id, 'action') === level),
    );
    return level ? [{ actions, groups: [group], level }] : [];
  });
  const ungrouped = analysis.action_flow.filter(
    (action) =>
      !action.group_id ||
      !analysis.action_groups.some((group) => group.id === action.group_id),
  );
  for (const level of priorityLevels) {
    const actions = ungrouped.filter(
      (action) => levelFor(action.id, 'action') === level,
    );
    if (actions.length) processes.push({ actions, groups: [], level });
  }
  const reviewFacts = [
    ...analysis.deadlines.map((item) => ({ ...item, text: item.display_text })),
    ...analysis.locations,
    ...analysis.eligibility,
    ...analysis.requirements,
    ...analysis.documents_required,
    ...analysis.benefits,
    ...analysis.warnings,
    ...analysis.additional_information,
    ...analysis.extracted_information,
    ...Object.entries(analysis.contact).flatMap(([label, item]) =>
      item ? [{ ...item, label }] : [],
    ),
  ];
  return (
    <SourceContext.Provider value={setSource}>
      <PriorityContext.Provider value={assessment.items}>
        <div className="instruction-result">
          {result.synthetic && (
            <div className="synthetic-notice">
              <Info size={16} aria-hidden="true" />
              Sample notice · Made for this demo.
            </div>
          )}
          <header className="result-heading">
            <h2>{analysis.document.title_english}</h2>
            {analysis.document.organization && (
              <p className="result-organization">
                {analysis.document.organization}
              </p>
            )}
            {analysis.summary &&
              !samePresentationText(
                analysis.summary,
                analysis.document.title_english,
              ) && <p className="result-summary">{analysis.summary}</p>}
          </header>
          <div
            className={`notice-classification importance-${assessment.level}`}
            role="note"
            aria-label="Notice importance"
          >
            <ImportanceBadge level={assessment.level} />
            {assessment.needsCheck && (
              <span className="uncertain-tag">Needs check</span>
            )}
            <p className="classification-reason">{assessment.explanation}</p>
            <p className="classification-scope">
              Based on the notice. Your eligibility has not been checked.
            </p>
          </div>
          {(assessment.needsCheck || analysis.uncertainties.length > 0) && (
            <p className="review-summary">
              <CircleAlert size={18} aria-hidden="true" />
              <a href={`#${reviewId}`}>
                Some details need checking. View uncertainties.
              </a>
            </p>
          )}
          <nav className="priority-navigation" aria-label="Importance levels">
            {priorityLevels.map((level) => (
              <a
                href={`#${factIdPrefix}-${level}`}
                key={level}
                className={`importance-${level}`}
              >
                <ImportanceBadge level={level} />
              </a>
            ))}
          </nav>
          <div className="priority-groups">
            {priorityLevels.map((level) => {
              const Icon = priorityIcons[level];
              const levelProcesses = processes.filter(
                (process) => process.level === level,
              );
              const hasContent =
                reviewFacts.some((item) => levelFor(item.id) === level) ||
                levelProcesses.length > 0;
              const actionsElsewhere =
                levelProcesses.length === 0 &&
                analysis.action_flow.some(
                  (action) => levelFor(action.id, 'action') === level,
                );
              const headingId = `${factIdPrefix}-${level}-heading`;
              const supporting = [
                ...inLevel(analysis.additional_information, level),
                ...inLevel(analysis.extracted_information, level),
              ];
              return (
                <section
                  key={level}
                  className={`priority-section importance-${level}`}
                  data-priority={level}
                  id={`${factIdPrefix}-${level}`}
                  aria-labelledby={headingId}
                >
                  <header className="priority-section-heading">
                    <Icon size={26} aria-hidden="true" />
                    <h2 id={headingId}>{priorityLabels[level]}</h2>
                  </header>
                  <p className="priority-section-description">
                    {level === 'important'
                      ? 'Obligations, critical dates, and conditions stated in the notice.'
                      : level === 'potential'
                        ? 'Opportunities and details to consider or check.'
                        : 'Nonessential background. No action is identified in these details.'}
                  </p>
                  {!hasContent ? (
                    <p className="priority-empty">
                      {actionsElsewhere
                        ? 'Actions at this level are shown with their related process above.'
                        : level === 'skippable'
                          ? 'Nothing confidently identified as skippable.'
                          : 'No information classified at this level.'}
                    </p>
                  ) : (
                    <div className="priority-section-content">
                      <DeadlineCard
                        items={inLevel(analysis.deadlines, level)}
                        factIdPrefix={factIdPrefix}
                      />
                      <WarningCard
                        items={inLevel(analysis.warnings, level)}
                        factIdPrefix={factIdPrefix}
                      />
                      {levelProcesses.length > 0 && (
                        <div className="priority-actions">
                          {levelProcesses.some((process) =>
                            process.actions.some(
                              (action) =>
                                levelFor(action.id, 'action') !== level,
                            ),
                          ) && (
                            <p className="process-note">
                              Related actions stay together to preserve their
                              order. Each action has its own importance label.
                            </p>
                          )}
                          {levelProcesses.map((process, index) => (
                            <InstructionFlow
                              key={
                                process.groups[0]?.id || `ungrouped-${index}`
                              }
                              actions={process.actions}
                              groups={process.groups}
                              context={{ analysis, factIdPrefix }}
                            />
                          ))}
                        </div>
                      )}
                      <EligibilityCard
                        items={inLevel(analysis.eligibility, level)}
                        factIdPrefix={factIdPrefix}
                      />
                      <RequirementCard
                        items={inLevel(analysis.requirements, level)}
                        factIdPrefix={factIdPrefix}
                      />
                      <DocumentChecklist
                        key={`${level}-${JSON.stringify(analysis.documents_required)}`}
                        items={inLevel(analysis.documents_required, level)}
                        factIdPrefix={factIdPrefix}
                        checkedIds={checkedDocumentIds}
                        onCheckedIdsChange={onDocumentProgressChange}
                        progressDisabled={documentProgressDisabled}
                      />
                      <LocationCard
                        items={inLevel(analysis.locations, level)}
                        factIdPrefix={factIdPrefix}
                      />
                      <BenefitCard
                        items={inLevel(analysis.benefits, level)}
                        factIdPrefix={factIdPrefix}
                      />
                      <ContactCard
                        contact={
                          Object.fromEntries(
                            Object.entries(analysis.contact).map(
                              ([key, item]) => [
                                key,
                                item && levelFor(item.id) === level
                                  ? item
                                  : null,
                              ],
                            ),
                          ) as Analysis['contact']
                        }
                        factIdPrefix={factIdPrefix}
                      />
                      {confirmed(supporting).length > 0 && (
                        <InformationCard title="Other details" icon={Info}>
                          <Facts
                            items={supporting}
                            section="additional_information"
                            factIdPrefix={factIdPrefix}
                          />
                        </InformationCard>
                      )}
                      <ReviewFacts
                        title="Details to check"
                        items={inLevel(reviewFacts, level)}
                      />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          <UncertaintyNotice
            analysis={analysis}
            id={reviewId}
            needsCheck={assessment.needsCheck}
          />
          <ExtractedInformation analysis={analysis} />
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
      </PriorityContext.Provider>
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
