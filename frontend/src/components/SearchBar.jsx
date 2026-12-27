import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Search, Map as MapIcon, MapPin, Plus, X } from 'lucide-react';
import './SearchBar.css';

const BASE_URL = import.meta.env.VITE_API_URL || '';

function SuggestionItem({ suggestion, onAdd, onShow, isHighlighted }) {
  return (
    <li className={`search-item${isHighlighted ? ' is-highlighted' : ''}`}>
      <MapPin size={15} strokeWidth={1.75} className="search-item-icon" />
      <div className="search-item-text">
        <span className="truncate">{suggestion.name}</span>
        {suggestion.subtitle && <small className="truncate">{suggestion.subtitle}</small>}
        <div className="search-item-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onAdd(suggestion)}
            aria-label={`Add ${suggestion.name} to list`}
          >
            <Plus size={14} strokeWidth={2} />
            Add to list
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onShow(suggestion)}
            aria-label={`Show ${suggestion.name} on map`}
          >
            <MapIcon size={14} strokeWidth={2} />
            Show on map
          </button>
        </div>
      </div>
    </li>
  );
}

const SearchBar = ({ onAdd, onShowOnMap, disabled }) => {
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [status, setStatus] = useState('idle');
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [isFocused, setIsFocused] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const inputRef = useRef(null);
  const canSearch = input.trim().length >= 2;

  useEffect(() => {
    const value = input.trim();
    if (value.length < 2) return undefined;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        const res = await fetch(
          `${BASE_URL}/api/geocode/autocomplete?text=${encodeURIComponent(value)}`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

        const valid = (Array.isArray(data.results) ? data.results : []).filter(
          (p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))
        );
        setSuggestions(valid);
        setStatus(valid.length ? 'ok' : 'empty');
        setHighlightedIdx(-1);
        setShowDropdown(true);
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('Place search failed:', err);
        setSuggestions([]);
        setStatus('error');
        setShowDropdown(true);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input, attempt]);

  const pick = useCallback(
    (prediction, action) => {
      action({
        name: prediction.name || prediction.subtitle || 'Unknown',
        lat: prediction.lat,
        lng: prediction.lng,
      });

      setInput('');
      setSuggestions([]);
      setStatus('idle');
      setShowDropdown(false);
      setHighlightedIdx(-1);
    },
    []
  );

  const handleKeyDown = (e) => {
    if (!showDropdown || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => Math.min(prev + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && highlightedIdx >= 0) {
      e.preventDefault();
      pick(suggestions[highlightedIdx], onAdd);
    } else if (e.key === 'Escape') {
      setShowDropdown(false);
      setHighlightedIdx(-1);
    }
  };

  const clearInput = () => {
    setInput('');
    setSuggestions([]);
    setStatus('idle');
    setShowDropdown(false);
    inputRef.current?.focus();
  };

  return (
    <div
      className="search"
      onBlur={(e) => {
        // Keep the results open while focus moves to their buttons.
        if (!e.currentTarget.contains(e.relatedTarget)) setShowDropdown(false);
      }}
    >
      <div className={`search-box${isFocused ? ' is-focused' : ''}${disabled ? ' is-disabled' : ''}`}>
        <Search size={15} strokeWidth={1.75} className="search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          value={input}
          disabled={disabled}
          aria-label="Search places"
          autoComplete="off"
          placeholder={disabled ? 'Stop limit reached (15/15)' : 'Search places in India…'}
          onChange={(e) => {
            const next = e.target.value;
            setInput(next);
            if (next.trim().length < 2) setStatus('idle');
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            setIsFocused(true);
            if (status === 'ok' || status === 'empty' || status === 'error') setShowDropdown(true);
          }}
          onBlur={() => setIsFocused(false)}
        />
        {status === 'loading' && <span className="spinner" aria-label="Searching" />}
        {input.length > 0 && !disabled && status !== 'loading' && (
          <button
            type="button"
            className="search-clear"
            onMouseDown={(e) => {
              e.preventDefault();
              clearInput();
            }}
            aria-label="Clear search"
          >
            <X size={14} strokeWidth={2} />
          </button>
        )}
      </div>

      <p className="sr-only" role="status">
        {status === 'ok' && showDropdown && canSearch
          ? `${suggestions.length} places found. Press Tab to reach the results.`
          : ''}
      </p>

      {showDropdown && canSearch && suggestions.length > 0 && (
        // Safari does not focus clicked buttons, so stop the press from blurring the input.
        <ul className="search-dropdown" onMouseDown={(e) => e.preventDefault()}>
          {suggestions.map((s, i) => (
            <SuggestionItem
              key={`${s.lat}-${s.lng}-${i}`}
              suggestion={s}
              onAdd={(s) => pick(s, onAdd)}
              onShow={(s) => pick(s, onShowOnMap)}
              isHighlighted={i === highlightedIdx}
            />
          ))}
        </ul>
      )}

      {showDropdown && canSearch && suggestions.length === 0 && (status === 'empty' || status === 'error') && (
        <div className="search-dropdown search-status" role="status">
          {status === 'empty' ? (
            'No matching places found. Try a broader query.'
          ) : (
            <>
              <p>Place search is temporarily unavailable.</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setAttempt((n) => n + 1)}
              >
                Try again
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchBar;
