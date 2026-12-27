import React from 'react';
import AuthMenu from './AuthMenu';

// A button, not a #hash link: a hash change would drop the router state that /result and /itinerary need.
const skipToContent = () => {
  const main = document.querySelector('main');
  if (!main) return;
  main.tabIndex = -1;
  main.focus();
};

/**
 * Architectural 52px top bar shared across all screens.
 */
const AppBar = ({ left, center, right, showAccount = true }) => (
  <header className="appbar">
    <button type="button" className="btn btn-primary btn-sm skip-link" onClick={skipToContent}>
      Skip to content
    </button>
    <div className="appbar-left">{left}</div>
    <div className="appbar-center">{center}</div>
    <div className="appbar-right">
      {right}
      {showAccount && <AuthMenu />}
    </div>
  </header>
);

export default AppBar;
