import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Search, MapPin, X } from 'lucide-react';
import './SearchBar.css';

const GEOAPIFY_KEY = import.meta.env.VITE_GEOAPIFY_API_KEY;

function SuggestionItem({ suggestion, onSelect, isHighlighted }) {
  return (
    <li
      role="option"
      aria-selected={isHighlighted}
      className={`search-item${isHighlighted ? ' is-highlighted' : ''}`}
      onMouseDown={(e) => {
        e.preventDefault();
        onSelect(suggestion);
      }}
    >
      <MapPin size={15} strokeWidth={1.75} className="search-item-icon" />
      <div className="search-item-text">
        <span className="truncate">{suggestion.name}</span>
        {suggestion.subtitle && <small className="truncate">{suggestion.subtitle}</small>}
      </div>
    </li>
  );
}

const SearchBar = ({ onAdd, disabled }) => {
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [status, setStatus] = useState('idle');
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [isFocused, setIsFocused] = useState(false);

  const inputRef = useRef(null);
  const canSearch = input.trim().length >= 2;

  useEffect(() => {
    const value = input.trim();
    if (value.length < 2) return undefined;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        let parsed = [];
        if (GEOAPIFY_KEY) {
          const res = await fetch(
            `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(value)}&limit=6&apiKey=${GEOAPIFY_KEY}`,
            { signal: controller.signal }
          );
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          parsed = (data.features || []).map((f) => ({
            name: f.properties?.name || f.properties?.formatted?.split(',')[0] || 'Unknown',
            subtitle: f.properties?.formatted || '',
            lat: Number(f.properties?.lat),
            lng: Number(f.properties?.lon),
          }));
        } else {
          // Fallback to OpenStreetMap Nominatim when VITE_GEOAPIFY_API_KEY is not configured.
          const res = await fetch(
            `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(value)}&limit=6`,
            { signal: controller.signal }
          );
          const data = await res.json().catch(() => []);
          if (!res.ok || !Array.isArray(data)) throw new Error(`HTTP ${res.status}`);
          parsed = data.map((item) => {
            const parts = String(item.display_name || '').split(',').map((s) => s.trim());
            return {
              name: item.name || parts[0] || 'Unknown',
              subtitle: item.display_name || '',
              lat: Number(item.lat),
              lng: Number(item.lon),
            };
          });
        }

        const valid = parsed.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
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
  }, [input]);

  const handleSelect = useCallback(
    (prediction) => {
      onAdd({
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
    [onAdd]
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
      handleSelect(suggestions[highlightedIdx]);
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
    <div className="search">
      <div className={`search-box${isFocused ? ' is-focused' : ''}${disabled ? ' is-disabled' : ''}`}>
        <Search size={15} strokeWidth={1.75} className="search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          value={input}
          disabled={disabled}
          role="combobox"
          aria-expanded={showDropdown}
          aria-label="Search places"
          autoComplete="off"
          placeholder={disabled ? 'Stop limit reached (15/15)' : 'Search city, landmark, or address…'}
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
          onBlur={() => {
            setIsFocused(false);
            setTimeout(() => setShowDropdown(false), 150);
          }}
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

      {showDropdown && canSearch && suggestions.length > 0 && (
        <ul className="search-dropdown" role="listbox">
          {suggestions.map((s, i) => (
            <SuggestionItem
              key={`${s.lat}-${s.lng}-${i}`}
              suggestion={s}
              onSelect={handleSelect}
              isHighlighted={i === highlightedIdx}
            />
          ))}
        </ul>
      )}

      {showDropdown && canSearch && suggestions.length === 0 && (status === 'empty' || status === 'error') && (
        <div className="search-dropdown search-status" role="status">
          {status === 'empty'
            ? 'No matching places found. Try a broader query.'
            : 'Place search is temporarily unavailable.'}
        </div>
      )}
    </div>
  );
};

export default SearchBar;
