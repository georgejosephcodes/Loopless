import React from 'react';
import { Link } from 'react-router-dom';

const Logo = ({ to = '/' }) => (
  <Link to={to} className="logo" aria-label="Loopless home">
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 17C5 11.477 9.477 7 15 7H17.5"
        stroke="var(--accent)"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
      <path
        d="M19 7C19 12.523 14.523 17 9 17H6.5"
        stroke="var(--origin)"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
      <circle cx="5" cy="17" r="2.5" fill="var(--origin)" />
      <circle cx="19" cy="7" r="2.5" fill="var(--accent)" />
    </svg>
    <span>Loopless</span>
  </Link>
);

export default Logo;
