import React from 'react';
import {
  Radar,
  MapPinPlus,
  ArrowLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  Route,
} from 'lucide-react';
import Modal from '../Modal';
import './AIModals.css';

const CATEGORIES = [
  'Mixed',
  'Nature',
  'Food',
  'Tourist',
  'Shopping',
  'Hidden Gems',
  'Historical',
  'Religious',
  'Adventure',
  'Nightlife',
  'Family Friendly',
  'Romantic',
  'Luxury',
  'Budget',
  'Photography Spots',
  'Road Trip',
  'Local Favorites',
  'Cafes',
  'Museums',
  'Beaches',
];

const EXAMPLE_PROMPTS = [
  'Weekend coffee crawl and galleries in Kochi within 15 km',
  'Historic forts, palaces and street food in Jaipur within 25 km',
  '3-day scenic beaches and sunset viewpoints in Goa',
  'Temples, ghats and local eats near Varanasi within 20 km',
];

const PIPELINE_STEPS = [
  { step: 1, defaultLabel: 'Parse trip intent & constraints' },
  { step: 2, defaultLabel: 'Discover candidate places' },
  { step: 3, defaultLabel: 'Validate GPS coordinates & radius' },
  { step: 4, defaultLabel: 'Compute road distance matrix' },
  { step: 5, defaultLabel: 'Solve shortest route (Held-Karp TSP)' },
  { step: 6, defaultLabel: 'Write stop summaries' },
];

const BackLink = ({ onClick, disabled }) => (
  <button
    type="button"
    className="btn btn-ghost btn-sm ai-back-btn"
    onClick={onClick}
    disabled={disabled}
  >
    <ArrowLeft size={15} strokeWidth={1.75} /> Back
  </button>
);

export const AIChooserModal = ({ onClose, onAutofill, onNaturalPlan, hasAnchor }) => (
  <Modal
    title="Discover stops with AI"
    description="Choose how to populate your route with verified real-world places."
    onClose={onClose}
  >
    <div className="ai-chooser-list">
      <button type="button" className="ai-chooser-item" onClick={onNaturalPlan}>
        <span className="ai-chooser-icon is-accent">
          <MapPinPlus size={17} strokeWidth={1.75} />
        </span>
        <span className="ai-chooser-text">
          <strong>Describe a trip</strong>
          <small>Write a natural prompt — AI parses intent, validates GPS, and solves the route</small>
        </span>
        <ChevronRight size={16} strokeWidth={1.75} style={{ color: 'var(--muted)' }} />
      </button>

      <button type="button" className="ai-chooser-item" onClick={onAutofill}>
        <span className="ai-chooser-icon">
          <Radar size={17} strokeWidth={1.75} />
        </span>
        <span className="ai-chooser-text">
          <strong>Nearby places by category</strong>
          <small>
            {hasAnchor
              ? 'Find verified stops around your first stop by category and radius'
              : 'Add your first stop on the planner first, then fill nearby spots'}
          </small>
        </span>
        <ChevronRight size={16} strokeWidth={1.75} style={{ color: 'var(--muted)' }} />
      </button>
    </div>
  </Modal>
);

export const NaturalPlanModal = ({
  prompt,
  setPrompt,
  loading,
  error,
  stepsState,
  previewResult,
  canDirectView = false,
  onGenerate,
  onApplyStops,
  onApplyAndOptimize,
  onResetPreview,
  onClose,
  onBack,
}) => {
  const hasSteps = Object.keys(stepsState || {}).length > 0;
  const hasPreview = Boolean(previewResult?.places?.length);

  return (
    <Modal
      title="Describe your trip"
      description="Our multi-step planner extracts your destination, validates real GPS coordinates, and computes the optimal order."
      onClose={onClose}
      size="lg"
      actions={
        hasPreview ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onResetPreview}>
              Try another prompt
            </button>
            <button type="button" className="btn btn-secondary" onClick={onApplyStops}>
              Add to planner
            </button>
            <button type="button" className="btn btn-accent" onClick={onApplyAndOptimize}>
              <Route size={15} strokeWidth={1.75} />
              {canDirectView ? 'View route' : 'Add & optimize route'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-accent"
              onClick={onGenerate}
              disabled={loading || !prompt.trim()}
            >
              {loading ? <span className="spinner" /> : <MapPinPlus size={15} strokeWidth={1.75} />}
              {loading ? 'Planning route…' : 'Generate stops'}
            </button>
          </>
        )
      }
    >
      {!hasPreview && !loading && <BackLink onClick={onBack} disabled={loading} />}

      {!hasPreview && (
        <>
          <label className="field">
            <span className="field-label">Trip description</span>
            <textarea
              className="input"
              rows={3}
              maxLength={500}
              autoFocus
              value={prompt}
              disabled={loading}
              placeholder="e.g., 1-day heritage temples and cafes in Kochi within 15 km…"
              onChange={(e) => setPrompt(e.target.value)}
            />
          </label>

          {!loading && (
            <div className="field">
              <span className="field-label">Quick examples</span>
              <div className="ai-examples">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="ai-example-chip"
                    onClick={() => setPrompt(ex)}
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {(loading || (hasSteps && !error)) && (
        <div className="agent-feed" role="status" aria-live="polite">
          <div className="agent-feed-head">
            <span>Agent pipeline</span>
            <span className="num">
              {Object.values(stepsState || {}).filter((s) => s.status === 'done').length} / 6
            </span>
          </div>
          {PIPELINE_STEPS.map(({ step, defaultLabel }) => {
            const state = stepsState?.[step];
            const status = state?.status || 'pending';
            const label = state?.label || defaultLabel;
            const meta = state?.data;

            return (
              <div
                key={step}
                className={`agent-step${status === 'active' ? ' is-active' : status === 'done' ? ' is-done' : ''}`}
              >
                <span className="agent-step-icon" aria-hidden="true">
                  {status === 'done' ? (
                    <CheckCircle2 size={15} strokeWidth={2} />
                  ) : status === 'active' ? (
                    <span className="spinner" />
                  ) : (
                    <Circle size={14} strokeWidth={1.75} />
                  )}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>{label}</div>
                  {step === 1 && status === 'done' && meta?.city && (
                    <div className="agent-step-meta">
                      <span className="badge badge-accent">{meta.city}</span>
                      {meta.radius && <span className="badge badge-teal">{meta.radius}</span>}
                      {Array.isArray(meta.categories) &&
                        meta.categories.slice(0, 3).map((cat) => (
                          <span key={cat} className="badge">{cat}</span>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasPreview && (
        <div className="field">
          <span className="field-label">
            <span>Verified stops in optimal order</span>
            <span className="num badge badge-teal">{previewResult.places.length} stops</span>
          </span>
          <ol className="ai-preview-list">
            {previewResult.places.map((p, idx) => (
              <li key={`${p.lat}-${p.lng}-${idx}`} className="ai-preview-row">
                <span className="ai-preview-num">{idx + 1}</span>
                <div className="ai-preview-info">
                  <strong className="truncate">{p.name}</strong>
                  {(p.description || p.reason) && <small>{p.description || p.reason}</small>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {error && (
        <div role="alert" className="alert alert-danger">
          {error}
        </div>
      )}
    </Modal>
  );
};

export const AutofillModal = ({
  anchorName,
  radius,
  setRadius,
  maxStops,
  setMaxStops,
  maxAvailable,
  category,
  setCategory,
  loading,
  onGenerate,
  onClose,
  onBack,
}) => (
  <Modal
    title="Nearby places"
    description={
      anchorName
        ? `Discovering verified places around ${anchorName}.`
        : 'Searches around your first stop for matching places.'
    }
    onClose={onClose}
    busy={loading}
    size="lg"
    actions={(
      <>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
          Cancel
        </button>
        <button type="button" className="btn btn-accent" onClick={onGenerate} disabled={loading}>
          {loading ? <span className="spinner" /> : <Radar size={15} strokeWidth={1.75} />}
          {loading ? 'Finding places…' : `Add up to ${maxStops} stops`}
        </button>
      </>
    )}
  >
    <BackLink onClick={onBack} disabled={loading} />

    <div className="field">
      <span className="field-label">Search radius</span>
      <div className="chip-row">
        {[5, 10, 25, 50, 100].map((r) => (
          <button
            key={r}
            type="button"
            className={`chip${radius === r ? ' is-active' : ''}`}
            onClick={() => setRadius(r)}
            aria-pressed={radius === r}
            disabled={loading}
          >
            {r} km
          </button>
        ))}
      </div>
    </div>

    <div className="field">
      <span className="field-label">
        <span>Stops to add</span>
        <span className="num badge badge-teal">{maxStops}</span>
      </span>
      <input
        type="range"
        aria-label="Stops to add"
        min="1"
        max={Math.max(1, maxAvailable)}
        value={maxStops}
        disabled={loading}
        onChange={(e) => setMaxStops(Number(e.target.value))}
        className="range-slider"
      />
    </div>

    <div className="field">
      <span className="field-label">Category focus</span>
      <div className="chip-row chip-scroll">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            className={`chip${category === c ? ' is-active' : ''}`}
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            disabled={loading}
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  </Modal>
);
