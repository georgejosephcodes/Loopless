import React from 'react';
import AuthMenu from './AuthMenu';

/**
 * Architectural 52px top bar shared across all screens.
 */
const AppBar = ({ left, center, right, showAccount = true }) => (
  <header className="appbar">
    <div className="appbar-left">{left}</div>
    <div className="appbar-center">{center}</div>
    <div className="appbar-right">
      {right}
      {showAccount && <AuthMenu />}
    </div>
  </header>
);

export default AppBar;
