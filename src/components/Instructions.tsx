import { useId, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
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
  type Analysis,
  type AnalysisResult,
  type Deadline,
  type Fact,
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
  position: number;
}) {
  const Icon = icons[action.icon];
  return (
    <div
      className={`instruction-step ${action.importance === 'critical' ? 'step-critical' : ''}`}
    >
      <div className="step-top">
        <span className="step-number">{String(position).padStart(2, '0')}</span>
        <Icon size={28} aria-hidden="true" />
      </div>
      <h3>{action.title}</h3>
      <p>{action.instruction}</p>
    </div>
  );
}

export function InstructionFlow({ actions }: { actions: ActionStep[] }) {
  const safeActions = confirmed(actions);
  const incomplete = safeActions.length !== actions.length;
  if (!safeActions.length) {
    return (
      <div className="empty-flow">
        <Info size={22} aria-hidden="true" />
        <p>
          {incomplete
            ? 'No actions could be confirmed. Check the uncertainties and original notice below.'
            : 'This notice has no explicit action steps. Review the information below.'}
        </p>
      </div>
    );
  }
  return (
    <section className="flow-section" aria-label="Instructions">
      <div className="section-heading">
        <div>
          <h2>
            {incomplete
              ? 'Confirmed actions — sequence needs review'
              : 'What to do'}
          </h2>
        </div>
        <span className="count-tag">
          {safeActions.length} {safeActions.length === 1 ? 'action' : 'actions'}
        </span>
      </div>
      {incomplete && (
        <p className="sequence-warning">
          <CircleAlert size={18} aria-hidden="true" />
          Some steps are unclear. Check the original for missing actions and
          their order.
        </p>
      )}
      <ol className={`instruction-flow ${incomplete ? 'incomplete-flow' : ''}`}>
        {safeActions.map((action, index) => (
          <li key={`${action.step}-${index}`}>
            <InstructionStep action={action} position={index + 1} />
            {!incomplete && index < safeActions.length - 1 && (
              <span className="step-arrow" aria-hidden="true">
                <ArrowRight className="desktop-arrow" size={20} />
                <ArrowDown className="mobile-arrow" size={20} />
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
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
  const safeItems = confirmed(items);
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
        </div>
      ))}
    </InformationCard>
  );
}

export function EligibilityCard({ items }: { items: Fact[] }) {
  const safeItems = confirmed(items);
  return safeItems.length ? (
    <InformationCard title="Who can apply" icon={Users}>
      <Facts items={safeItems} />
    </InformationCard>
  ) : null;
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

export function UncertaintyNotice({ analysis }: { analysis: Analysis }) {
  if (!analysis.uncertainties.length) return null;
  return (
    <aside className="uncertainty-notice" aria-label="Uncertainties">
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
            {analysis.action_flow.map((item, index) => (
              <ExtractedFact
                key={index}
                label={`${item.step}. ${item.title}`}
                fact={{
                  text: item.instruction,
                  source_quote: item.source_quotes.join('\n'),
                  certainty: item.certainty,
                  reason: item.reason,
                }}
              />
            ))}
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
                    Start: {item.start || 'Not stated'} · End:{' '}
                    {item.end || 'Not stated'}
                  </p>
                )}
              </div>
            ))}
          </>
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
  return (
    <div className="instruction-result">
      {result.synthetic && (
        <div className="synthetic-notice">
          <Info size={16} aria-hidden="true" />
          Sample notice · Made for this demo.
        </div>
      )}
      <div className="result-heading">
        <span className="eyebrow">VISUAL INSTRUCTIONS</span>
        <h2>{analysis.document.title_english}</h2>
        {analysis.document.organization && (
          <p className="result-organization">
            {analysis.document.organization}
          </p>
        )}
        {analysis.summary && (
          <p className="result-summary">{analysis.summary}</p>
        )}
      </div>
      <UncertaintyNotice analysis={analysis} />
      <InstructionFlow actions={analysis.action_flow} />
      <div className="support-heading">
        <h2>Details</h2>
      </div>
      <div
        className="information-grid"
        role="region"
        aria-label="Supporting information"
      >
        <DeadlineCard items={analysis.deadlines} />
        <EligibilityCard items={analysis.eligibility} />
        <RequirementCard items={analysis.requirements} />
        <DocumentChecklist
          key={JSON.stringify(analysis.documents_required)}
          items={analysis.documents_required}
        />
        <BenefitCard items={analysis.benefits} />
        <WarningCard items={analysis.warnings} />
        <ContactCard contact={analysis.contact} />
        {confirmed(analysis.additional_information).length > 0 && (
          <InformationCard title="Good to know" icon={Info}>
            <Facts items={confirmed(analysis.additional_information)} />
          </InformationCard>
        )}
      </div>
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
