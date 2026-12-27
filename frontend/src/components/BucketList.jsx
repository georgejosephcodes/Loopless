import React, { useRef, useState } from 'react';
import {
  Route,
  GripVertical,
  Radar,
  Waypoints,
  MapPinPlus,
  Locate,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  X,
} from 'lucide-react';
import SearchBar from './SearchBar';
import { pinFor } from '../constants/pins';
import './BucketList.css';

const MAX_STOPS = 15;

function ListItem({
  item,
  index,
  count,
  isLast,
  isSelected,
  isRemoving,
  onSelect,
  onRemove,
  onMove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  isDragging,
  mode,
}) {
  const pin = pinFor(index);
  const roleLabel =
    mode === 'oneway'
      ? index === 0
        ? 'Origin'
        : index === count - 1
          ? 'Destination'
          : null
      : index === 0
        ? 'Origin & return'
        : null;

  return (
    <li
      className={`bucket-item${isSelected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}${isRemoving ? ' is-removing' : ''}`}
      draggable={!isRemoving}
      onDragStart={(e) => onDragStart(e, index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={(e) => onDrop(e, index)}
      onDragEnd={onDragEnd}
      onClick={() => !isRemoving && onSelect?.(index)}
    >
      <div className="bucket-rail" aria-hidden="true">
        <span className="bucket-pin" style={{ background: pin.bg, color: pin.fg }}>
          {index + 1}
        </span>
        {!isLast && <span className="bucket-rail-line" />}
      </div>

      <div className="bucket-body">
        <button
          type="button"
          className="bucket-select-btn"
          onClick={(e) => {
            e.stopPropagation();
            if (!isRemoving) onSelect?.(index);
          }}
          aria-pressed={isSelected}
        >
          <span className="bucket-name">
            <span className="bucket-name-text truncate">{item.name}</span>
            {roleLabel && (
              <span className={`bucket-role ${index === 0 ? 'is-origin' : 'is-dest'}`}>
                {roleLabel}
              </span>
            )}
            {(item.description || item.reason) && (
              <span className="bucket-stop-desc">{item.description || item.reason}</span>
            )}
          </span>
        </button>

        <div className="bucket-row-actions">
          <div className="bucket-move-group">
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              disabled={index === 0}
              onClick={(e) => {
                e.stopPropagation();
                onMove(index, index - 1);
              }}
              aria-label={`Move ${item.name} up`}
              title="Move up"
            >
              <ChevronUp size={14} strokeWidth={2} />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              disabled={index === count - 1}
              onClick={(e) => {
                e.stopPropagation();
                onMove(index, index + 1);
              }}
              aria-label={`Move ${item.name} down`}
              title="Move down"
            >
              <ChevronDown size={14} strokeWidth={2} />
            </button>
          </div>

          <GripVertical size={15} strokeWidth={1.75} className="bucket-grip" aria-hidden="true" />

          <button
            type="button"
            className="icon-btn icon-btn-sm bucket-remove"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(item.id);
            }}
            aria-label={`Remove ${item.name}`}
            title="Remove stop"
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </li>
  );
}

const BucketList = ({
  list,
  selectedIdx,
  onSelectStop,
  onAddLocation,
  onShowOnMap,
  onRemove,
  onClearAll,
  onOptimize,
  onReorder,
  onSuggestStops,
  onDescribeTrip,
  onAutofillNearby,
  onDetectLocation,
  locating,
  loading,
  mode = 'roundtrip',
  setMode,
  collapseButton,
}) => {
  const count = list.length;
  const isFull = count >= MAX_STOPS;
  const canOptimize = count >= 2 && !loading;

  const dragIndex = useRef(null);
  const [draggingIdx, setDraggingIdx] = useState(null);
  const [removingIds, setRemovingIds] = useState(() => new Set());

  const handleAnimatedRemove = (id) => {
    setRemovingIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    window.setTimeout(() => {
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      onRemove(id);
    }, 150);
  };

  const handleMove = (from, to) => {
    if (to < 0 || to >= list.length || from === to || !onReorder) return;
    const reordered = [...list];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    onReorder(reordered);
  };

  const handleDragStart = (e, index) => {
    dragIndex.current = index;
    setDraggingIdx(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (e, index) => {
    e.preventDefault();
    if (dragIndex.current === null || dragIndex.current === index || !onReorder) return;
    handleMove(dragIndex.current, index);
    dragIndex.current = null;
    setDraggingIdx(null);
  };

  const handleDragEnd = () => {
    dragIndex.current = null;
    setDraggingIdx(null);
  };

  const statusText =
    count === 0
      ? 'Pick at least 2 stops'
      : count === 1
        ? 'Add 1 more stop'
        : `${count} stops · ${mode === 'oneway' ? 'One-way' : 'Round trip'}`;

  return (
    <div className="bucket">
      <div className="bucket-top">
        <div className="bucket-head-row">
          <div className="bucket-title-group">
            <h1 className="dock-title">Trip Planner</h1>
            <span className={`bucket-count num${isFull ? ' is-full' : ''}`}>
              {count}/{MAX_STOPS}
            </span>
          </div>

          <div className="bucket-head-actions">
            {count > 0 && (
              <button type="button" className="btn-inline-clear" onClick={onClearAll}>
                Clear all
              </button>
            )}
            {collapseButton}
          </div>
        </div>

        <SearchBar onAdd={onAddLocation} onShowOnMap={onShowOnMap} disabled={isFull} />

        <div className="bucket-controls-row dock-collapsible">
          {setMode && (
            <div className="segmented" role="group" aria-label="Route mode">
              <span
                className="segmented-thumb"
                aria-hidden="true"
                style={{ transform: mode === 'oneway' ? 'translateX(100%)' : 'translateX(0)' }}
              />
              <button
                type="button"
                className={`segmented-btn${mode === 'roundtrip' ? ' is-active' : ''}`}
                onClick={() => setMode('roundtrip')}
                aria-pressed={mode === 'roundtrip'}
              >
                Round trip
              </button>
              <button
                type="button"
                className={`segmented-btn${mode === 'oneway' ? ' is-active' : ''}`}
                onClick={() => setMode('oneway')}
                aria-pressed={mode === 'oneway'}
              >
                One-way
              </button>
            </div>
          )}

          {onSuggestStops && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onSuggestStops}>
              <Waypoints size={14} strokeWidth={1.5} /> AI plan
            </button>
          )}
        </div>

        <div
          className="bucket-progress"
          role="progressbar"
          aria-label="Stop capacity"
          aria-valuemin={0}
          aria-valuemax={MAX_STOPS}
          aria-valuenow={count}
        >
          <div
            className={`bucket-progress-bar${isFull ? ' is-full' : ''}`}
            style={{ transform: `scaleX(${count / MAX_STOPS})` }}
          />
        </div>
      </div>

      <div className="dock-scroll">
        {count === 0 ? (
          <div className="workbench-empty">
            <div className="workbench-empty-copy">
              <h2>
                {mode === 'oneway'
                  ? 'Plan a one-way route'
                  : 'Plan one clean loop'}
              </h2>
              <p>
                Search stops above, describe a trip in plain words, or pull places around your location.
              </p>
            </div>

            <div className="starter-list">
              {onDescribeTrip && (
                <button type="button" className="starter-card" onClick={onDescribeTrip}>
                  <span className="starter-icon">
                    <MapPinPlus size={16} strokeWidth={1.5} />
                  </span>
                  <span className="starter-text">
                    <strong>Describe a trip</strong>
                    <small>e.g. 1-day cafes and forts in Kochi</small>
                  </span>
                  <ChevronRight size={15} strokeWidth={1.5} className="starter-chevron" style={{ color: 'var(--muted)' }} />
                </button>
              )}

              {onDetectLocation && (
                <button
                  type="button"
                  className="starter-card"
                  onClick={onDetectLocation}
                  disabled={locating}
                >
                  <span className="starter-icon starter-icon-blue">
                    {locating ? <span className="spinner" /> : <Locate size={16} strokeWidth={1.5} />}
                  </span>
                  <span className="starter-text">
                    <strong>Explore nearby</strong>
                    <small>Find stops around your location</small>
                  </span>
                  <ChevronRight size={15} strokeWidth={1.5} className="starter-chevron" style={{ color: 'var(--muted)' }} />
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <ul className="bucket-list">
              {list.map((item, index) => (
                <ListItem
                  key={item.id}
                  item={item}
                  index={index}
                  count={count}
                  isLast={index === count - 1}
                  isSelected={selectedIdx === index}
                  isRemoving={removingIds.has(item.id)}
                  onSelect={onSelectStop}
                  onRemove={handleAnimatedRemove}
                  onMove={handleMove}
                  onDragStart={handleDragStart}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  onDragEnd={handleDragEnd}
                  isDragging={draggingIdx === index}
                  mode={mode}
                />
              ))}
            </ul>

            {count === 1 && onAutofillNearby && (
              <div className="bucket-contextual">
                <button type="button" className="starter-card" onClick={onAutofillNearby}>
                  <span className="starter-icon starter-icon-teal">
                    <Radar size={16} strokeWidth={1.75} />
                  </span>
                  <span className="starter-text">
                    <strong>Find nearby stops</strong>
                    <small className="truncate">Autofill around {list[0].name}</small>
                  </span>
                  <ChevronRight size={16} strokeWidth={1.75} style={{ color: 'var(--muted)' }} />
                </button>
              </div>
            )}

            {count >= 2 && (
              <p className="bucket-hint">
                <GripVertical size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {mode === 'oneway'
                    ? 'Stop 1 is Origin and last stop is Destination · drag or use arrows to reorder'
                    : 'Stop 1 is Origin & Return · drag or click a stop to highlight'}
                </span>
              </p>
            )}
          </>
        )}
      </div>

      <div className="dock-footer">
        <div className="bucket-foot-meta dock-collapsible">
          <span className="num">{statusText}</span>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          onClick={onOptimize}
          disabled={!canOptimize}
        >
          {loading ? <span className="spinner" /> : <Route size={16} strokeWidth={1.5} />}
          {loading ? 'Optimizing…' : 'Optimize route'}
        </button>
      </div>
    </div>
  );
};

export default BucketList;
