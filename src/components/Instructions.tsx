import { useId, useState, type CSSProperties, type ReactNode } from 'react';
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
  MapPin,
  PencilLine,
  Phone,
  Search,
  Send,
  Users,
  Wallet,
  ExternalLink,
  type LucideIcon,
} from 'lucide-react';
import {
  confirmed,
  type ActionStep,
  type ActionGroup,
  type ActionLink,
  type Analysis,
  type AnalysisResult,
  type Deadline,
  type Fact,
  type Location,
} from '../../shared/schema';
import { safeContactLink } from '../contact';
import { samePresentationText } from '../visualText';
import { CalendarVisual, NumericText } from './VisualFacts';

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
  };

function factId(prefix: string | undefined, section: string, index: number) {
  return prefix ? `${prefix}-${section}-${index}` : undefined;
}

function ActionContext({
  action,
  context,
}: {
  action: ActionStep;
  context: InstructionContext;
}) {
  if (action.certainty !== 'confirmed' || action.reason !== null) return null;
  const links = context.analysis.action_links.flatMap((link) => {
    const target = context.analysis[link.section][link.index];
    if (
      link.step !== action.step ||
      link.certainty !== 'confirmed' ||
      link.reason !== null ||
      !target ||
      target.certainty !== 'confirmed' ||
      target.reason !== null
    )
      return [];
    const text = 'display_text' in target ? target.display_text : target.text;
    if (samePresentationText(action.instruction, text)) return [];
    return [{ link, target, text }];
  });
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
          <li key={`${link.section}-${link.index}`}>
            <a
              href={`#${factId(context.factIdPrefix, link.section, link.index)}`}
              data-context-section={link.section}
              data-context-index={link.index}
              data-context-indices={entries
                .map((entry) => entry.link.index)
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
}: {
  action: ActionStep;
  position?: number;
  context?: InstructionContext;
}) {
  const Icon = icons[action.icon];
  return (
    <div
      className={`instruction-step ${action.importance === 'critical' ? 'step-critical' : ''}`}
    >
      <div className="step-top">
        {position !== undefined && (
          <span className="step-number">
            {String(position).padStart(2, '0')}
          </span>
        )}
        <Icon size={28} aria-hidden="true" />
      </div>
      <h4>
        <NumericText text={action.title} />
      </h4>
      {!samePresentationText(action.title, action.instruction) && (
        <p>
          <NumericText text={action.instruction} />
        </p>
      )}
      {context && <ActionContext action={action} context={context} />}
      {action.importance === 'critical' && (
        <span className="critical-label">
          <CircleAlert size={15} aria-hidden="true" />
          Important
        </span>
      )}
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
  if (!actions.length) return <MissingAnswer />;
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
        const safeActions = confirmed(groupActions);
        const incomplete = safeActions.length !== groupActions.length;
        const sequential = group?.relationship === 'sequence' && !incomplete;
        const List = sequential ? 'ol' : 'ul';
        const GroupIcon =
          group?.relationship === 'sequence' ? ListChecks : LayoutGrid;
        return (
          <section
            className="action-group"
            key={group ? `group:${group.id}` : 'ungrouped'}
            data-group-id={group?.id || ''}
            data-relationship={group?.relationship || 'unspecified'}
            style={
              {
                '--group-hue': String((groupIndex * 137.508) % 360),
              } as CSSProperties
            }
            aria-label={group?.title || 'Actions'}
          >
            <div className="action-group-heading">
              <GroupIcon size={23} aria-hidden="true" />
              <h3>
                {group?.title || (groups.length ? 'Other actions' : 'Actions')}
              </h3>
              {group?.relationship === 'independent' && (
                <span className="relationship-label">Separate actions</span>
              )}
            </div>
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
              <MissingAnswer />
            ) : (
              <List
                className={`instruction-flow ${sequential ? 'sequence-flow' : 'unconnected-flow'}`}
              >
                {safeActions.map((action, index) => (
                  <li key={`${action.step}-${index}`}>
                    <InstructionStep
                      action={action}
                      position={sequential ? index + 1 : undefined}
                      context={context}
                    />
                    {sequential && index < safeActions.length - 1 && (
                      <span className="step-arrow" aria-hidden="true">
                        <ArrowRight className="desktop-arrow" size={20} />
                        <ArrowDown className="mobile-arrow" size={20} />
                      </span>
                    )}
                  </li>
                ))}
              </List>
            )}
          </section>
        );
      })}
    </div>
  );
}

function MissingAnswer({ text = 'No details found' }: { text?: string }) {
  return (
    <p className="question-placeholder">
      <Info size={18} aria-hidden="true" />
      {text}
    </p>
  );
}

function QuestionSection({
  question,
  icon: Icon,
  children,
}: {
  question: 'what' | 'when' | 'who' | 'where' | 'how' | 'extra';
  icon: LucideIcon;
  children: ReactNode;
}) {
  const headingId = useId();
  const label = question[0].toUpperCase() + question.slice(1);
  return (
    <section
      className={`question-section question-${question}`}
      data-question={question}
      aria-labelledby={headingId}
    >
      <header className="question-heading">
        <span className="question-icon">
          <Icon size={24} aria-hidden="true" />
        </span>
        <h2 id={headingId}>{label}</h2>
      </header>
      <div className="question-content">{children}</div>
    </section>
  );
}

function ReviewFacts({
  items,
  title,
}: {
  items: Array<Fact & { label?: string }>;
  title: string;
}) {
  const uncertainItems = items.filter((item) => item.certainty === 'uncertain');
  if (!uncertainItems.length) return null;
  return (
    <aside className="question-review" aria-label={title}>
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
        (item, index) =>
          item.certainty === 'confirmed' && (
            <li
              className="fact-tile"
              id={section ? factId(factIdPrefix, section, index) : undefined}
              key={index}
            >
              <Icon size={22} aria-hidden="true" />
              <span>
                <NumericText text={item.text} />
              </span>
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
      {safeItems.map((item, index) => (
        <div
          className={`deadline-item ${item.importance === 'critical' ? 'deadline-critical' : ''}`}
          key={index}
          id={factId(factIdPrefix, 'deadlines', items.indexOf(item))}
        >
          <span>{item.label}</span>
          <CalendarVisual start={item.start} end={item.end} />
          <p>{item.display_text}</p>
          {item.importance === 'critical' && (
            <span className="critical-label">
              <CircleAlert size={15} aria-hidden="true" />
              Important
            </span>
          )}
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
        {safeItems.map((item, index) => (
          <div
            className="location-tile"
            key={index}
            id={factId(factIdPrefix, 'locations', items.indexOf(item))}
          >
            <dt>
              <MapPin size={22} aria-hidden="true" />
              {item.label}
            </dt>
            <dd>
              <NumericText text={item.text} />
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
}: {
  items: Fact[];
  factIdPrefix?: string;
}) {
  const safeItems = confirmed(items);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const id = useId();
  if (!safeItems.length) return null;
  const toggle = (index: number) =>
    setChecked((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  return (
    <InformationCard title="Documents to prepare" icon={FileText}>
      <ul className="document-checklist">
        {safeItems.map((item, index) => (
          <li
            key={index}
            id={factId(factIdPrefix, 'documents_required', items.indexOf(item))}
          >
            <input
              id={`${id}-${index}`}
              type="checkbox"
              checked={checked.has(index)}
              onChange={() => toggle(index)}
            />
            <label htmlFor={`${id}-${index}`}>
              <NumericText text={item.text} />
            </label>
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

export function ContactCard({ contact }: { contact: Analysis['contact'] }) {
  const entries = (
    Object.entries(contact) as [keyof Analysis['contact'], Fact | null][]
  ).filter(([, fact]) => fact?.certainty === 'confirmed');
  if (!entries.length) return null;
  const contactIcons = {
    department: Users,
    phone: Phone,
    email: Mail,
    website: ExternalLink,
  };
  return (
    <InformationCard title="Contact" icon={Mail}>
      <dl className="contact-list">
        {entries.map(([kind, fact]) => {
          if (!fact) return null;
          const Icon = contactIcons[kind];
          const href = safeContactLink(kind, fact.text);
          return (
            <div key={kind}>
              <dt>
                <Icon size={16} aria-hidden="true" />
                <span>{kind}</span>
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
}: {
  analysis: Analysis;
  id?: string;
}) {
  if (!analysis.uncertainties.length) return null;
  return (
    <aside className="uncertainty-notice" aria-label="Uncertainties" id={id}>
      <CircleAlert size={24} aria-hidden="true" />
      <div>
        <h3>Check these details</h3>
        <p>Some text is unclear. Check these details in the original notice.</p>
        <ul>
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

function ExtractedFact({ label, fact }: { label?: string; fact: Fact }) {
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
                    text: item.instruction,
                    source_quote: item.source_quotes.join('\n'),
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
                {(item.start || item.end) && (
                  <p className="date-metadata">
                    Start: {item.start || 'Unavailable'} · End:{' '}
                    {item.end || 'Unavailable'}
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
                (item) => item.step === link.step,
              );
              const target = analysis[link.section][link.index];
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
}: {
  result: AnalysisResult;
  debugEnabled: boolean;
}) {
  const { analysis } = result;
  const reviewId = useId();
  const factIdPrefix = useId();
  const hasExtra = [
    analysis.benefits,
    analysis.warnings,
    analysis.additional_information,
  ].some((items) => items.length > 0);
  const hasConfirmedHow =
    confirmed(analysis.action_flow).length > 0 ||
    confirmed(analysis.requirements).length > 0 ||
    confirmed(analysis.documents_required).length > 0;
  const contactFacts = Object.entries(analysis.contact).flatMap(
    ([label, fact]) => (fact ? [{ ...fact, label }] : []),
  );
  return (
    <div className="instruction-result">
      {result.synthetic && (
        <div className="synthetic-notice">
          <Info size={16} aria-hidden="true" />
          Sample notice · Made for this demo.
        </div>
      )}
      <div className="question-template">
        <QuestionSection question="what" icon={FileText}>
          <div className="result-heading">
            <h3>{analysis.document.title_english}</h3>
            {analysis.document.organization && (
              <p className="result-organization">
                {analysis.document.organization}
              </p>
            )}
            {analysis.summary ? (
              !samePresentationText(
                analysis.summary,
                analysis.document.title_english,
              ) && <p className="result-summary">{analysis.summary}</p>
            ) : (
              <MissingAnswer />
            )}
          </div>
          {analysis.uncertainties.length > 0 && (
            <p className="review-summary">
              <CircleAlert size={18} aria-hidden="true" />
              <a href={`#${reviewId}`}>
                {analysis.uncertainties.length}{' '}
                {analysis.uncertainties.length === 1
                  ? 'detail needs'
                  : 'details need'}{' '}
                review
              </a>
            </p>
          )}
        </QuestionSection>
        <QuestionSection question="when" icon={CalendarDays}>
          {confirmed(analysis.deadlines).length ? (
            <DeadlineCard
              items={analysis.deadlines}
              factIdPrefix={factIdPrefix}
            />
          ) : (
            <MissingAnswer />
          )}
          <ReviewFacts
            title="Dates to check"
            items={analysis.deadlines.map((item) => ({
              ...item,
              text: item.display_text,
            }))}
          />
        </QuestionSection>
        <QuestionSection question="who" icon={Users}>
          {confirmed(analysis.eligibility).length ? (
            <EligibilityCard
              items={analysis.eligibility}
              factIdPrefix={factIdPrefix}
            />
          ) : (
            <MissingAnswer />
          )}
          <ReviewFacts
            title="Eligibility to check"
            items={analysis.eligibility}
          />
        </QuestionSection>
        <QuestionSection question="where" icon={MapPin}>
          {confirmed(analysis.locations).length ? (
            <LocationCard
              items={analysis.locations}
              factIdPrefix={factIdPrefix}
            />
          ) : (
            <MissingAnswer />
          )}
          <ReviewFacts title="Locations to check" items={analysis.locations} />
        </QuestionSection>
        <QuestionSection question="how" icon={ListChecks}>
          {analysis.action_flow.length > 0 && (
            <InstructionFlow
              actions={analysis.action_flow}
              groups={analysis.action_groups}
              context={{ analysis, factIdPrefix }}
            />
          )}
          {!hasConfirmedHow && analysis.action_flow.length === 0 && (
            <MissingAnswer
              text={contactFacts.length ? 'No instructions found' : undefined}
            />
          )}
          <div className="how-information">
            <RequirementCard
              items={analysis.requirements}
              factIdPrefix={factIdPrefix}
            />
            <DocumentChecklist
              key={JSON.stringify(analysis.documents_required)}
              items={analysis.documents_required}
              factIdPrefix={factIdPrefix}
            />
            <ContactCard contact={analysis.contact} />
          </div>
          <ReviewFacts
            title="Requirements to check"
            items={analysis.requirements}
          />
          <ReviewFacts
            title="Documents to check"
            items={analysis.documents_required}
          />
          <ReviewFacts title="Contacts to check" items={contactFacts} />
        </QuestionSection>
        {hasExtra && (
          <QuestionSection question="extra" icon={Info}>
            <div
              className="information-grid"
              role="region"
              aria-label="Supporting information"
            >
              <BenefitCard
                items={analysis.benefits}
                factIdPrefix={factIdPrefix}
              />
              <WarningCard
                items={analysis.warnings}
                factIdPrefix={factIdPrefix}
              />
              {confirmed(analysis.additional_information).length > 0 && (
                <details className="additional-details">
                  <summary>
                    <Info size={21} aria-hidden="true" />
                    Other details
                    <span className="expand-symbol" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <Facts items={analysis.additional_information} />
                </details>
              )}
            </div>
            <ReviewFacts title="Benefits to check" items={analysis.benefits} />
            <ReviewFacts title="Warnings to check" items={analysis.warnings} />
            <ReviewFacts
              title="Other information to check"
              items={analysis.additional_information}
            />
          </QuestionSection>
        )}
      </div>
      <UncertaintyNotice analysis={analysis} id={reviewId} />
      <ExtractedInformation analysis={analysis} />
      {debugEnabled && <DebugPanel result={result} />}
    </div>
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
