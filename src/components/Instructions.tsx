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
  type Analysis,
  type AnalysisResult,
  type Deadline,
  type Fact,
  type Location,
} from '../../shared/schema';
import { safeContactLink } from '../contact';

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
}: {
  action: ActionStep;
  position?: number;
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
      <h4>{action.title}</h4>
      <p>{action.instruction}</p>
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
}: {
  actions: ActionStep[];
  groups?: ActionGroup[];
}) {
  if (!actions.length) return <MissingAnswer subject="actions" />;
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
                  ? 'Sequence needs review. Some steps are unclear; check the original for missing actions and their order.'
                  : 'Some actions are unclear. Check the original before proceeding.'}
              </p>
            )}
            {!group && (
              <p className="group-caption">
                No sequence is confirmed. Check the original for order.
              </p>
            )}
            {!safeActions.length ? (
              <MissingAnswer subject="actions" />
            ) : (
              <List
                className={`instruction-flow ${sequential ? 'sequence-flow' : 'unconnected-flow'}`}
              >
                {safeActions.map((action, index) => (
                  <li key={`${action.step}-${index}`}>
                    <InstructionStep
                      action={action}
                      position={sequential ? index + 1 : undefined}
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

function MissingAnswer({ subject }: { subject: string }) {
  return (
    <p className="question-placeholder">
      <Info size={18} aria-hidden="true" />
      No confirmed {subject}. Check the original.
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

function Facts({ items }: { items: Fact[] }) {
  return (
    <ul className="fact-list">
      {items.map((item, index) => (
        <li key={index}>{item.text}</li>
      ))}
    </ul>
  );
}

export function DeadlineCard({ items }: { items: Deadline[] }) {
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
        >
          <span>{item.label}</span>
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

export function EligibilityCard({ items }: { items: Fact[] }) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard title="Audience & eligibility" icon={Users}>
      <Facts items={safeItems} />
    </InformationCard>
  ) : null;
}

export function LocationCard({ items }: { items: Location[] }) {
  const safeItems = confirmed(items);
  if (!safeItems.length) return null;
  return (
    <InformationCard title="Locations" icon={MapPin} className="location-card">
      <dl className="location-list">
        {safeItems.map((item, index) => (
          <div key={index}>
            <dt>{item.label}</dt>
            <dd>{item.text}</dd>
          </div>
        ))}
      </dl>
    </InformationCard>
  );
}

export function RequirementCard({ items }: { items: Fact[] }) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard title="Requirements" icon={ClipboardList}>
      <Facts items={safeItems} />
    </InformationCard>
  ) : null;
}

export function DocumentChecklist({ items }: { items: Fact[] }) {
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
      <p className="card-caption">Tick these off as you get ready.</p>
      <ul className="document-checklist">
        {safeItems.map((item, index) => (
          <li key={index}>
            <input
              id={`${id}-${index}`}
              type="checkbox"
              checked={checked.has(index)}
              onChange={() => toggle(index)}
            />
            <label htmlFor={`${id}-${index}`}>{item.text}</label>
          </li>
        ))}
      </ul>
    </InformationCard>
  );
}

export function BenefitCard({ items }: { items: Fact[] }) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard
      title="Benefits & support"
      icon={GraduationCap}
      className="benefit-card"
    >
      <Facts items={safeItems} />
    </InformationCard>
  ) : null;
}

export function WarningCard({ items }: { items: Fact[] }) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard
      title="Before you proceed"
      icon={CircleAlert}
      className="warning-card"
    >
      <Facts items={safeItems} />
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
  const hasExtra =
    [
      analysis.benefits,
      analysis.warnings,
      analysis.additional_information,
    ].some((items) => items.length > 0) ||
    Object.values(analysis.contact).some(Boolean);
  const hasConfirmedHow =
    confirmed(analysis.action_flow).length > 0 ||
    confirmed(analysis.requirements).length > 0 ||
    confirmed(analysis.documents_required).length > 0;
  const uncertainContacts = Object.entries(analysis.contact).flatMap(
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
              <p className="result-summary">{analysis.summary}</p>
            ) : (
              <MissingAnswer subject="purpose" />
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
            <DeadlineCard items={analysis.deadlines} />
          ) : (
            <MissingAnswer subject="dates or times" />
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
            <EligibilityCard items={analysis.eligibility} />
          ) : (
            <MissingAnswer subject="audience or eligibility" />
          )}
          <ReviewFacts
            title="Eligibility to check"
            items={analysis.eligibility}
          />
        </QuestionSection>
        <QuestionSection question="where" icon={MapPin}>
          {confirmed(analysis.locations).length ? (
            <LocationCard items={analysis.locations} />
          ) : (
            <MissingAnswer subject="location" />
          )}
          <ReviewFacts title="Locations to check" items={analysis.locations} />
        </QuestionSection>
        <QuestionSection question="how" icon={ListChecks}>
          {analysis.action_flow.length > 0 && (
            <InstructionFlow
              actions={analysis.action_flow}
              groups={analysis.action_groups}
            />
          )}
          {!hasConfirmedHow && analysis.action_flow.length === 0 && (
            <MissingAnswer subject="instructions" />
          )}
          <div className="how-information">
            <RequirementCard items={analysis.requirements} />
            <DocumentChecklist
              key={JSON.stringify(analysis.documents_required)}
              items={analysis.documents_required}
            />
          </div>
          <ReviewFacts
            title="Requirements to check"
            items={analysis.requirements}
          />
          <ReviewFacts
            title="Documents to check"
            items={analysis.documents_required}
          />
        </QuestionSection>
        {hasExtra && (
          <QuestionSection question="extra" icon={Info}>
            <div
              className="information-grid"
              role="region"
              aria-label="Supporting information"
            >
              <BenefitCard items={analysis.benefits} />
              <WarningCard items={analysis.warnings} />
              <ContactCard contact={analysis.contact} />
              {confirmed(analysis.additional_information).length > 0 && (
                <InformationCard title="Good to know" icon={Info}>
                  <Facts items={confirmed(analysis.additional_information)} />
                </InformationCard>
              )}
            </div>
            <ReviewFacts title="Benefits to check" items={analysis.benefits} />
            <ReviewFacts title="Warnings to check" items={analysis.warnings} />
            <ReviewFacts title="Contacts to check" items={uncertainContacts} />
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
