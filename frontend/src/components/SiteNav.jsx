import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '@clerk/react';

const linkClass = ({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`;
const wideLinkClass = (state) => `${linkClass(state)} nav-link-wide`;

/** Primary links for the public pages. On narrow screens the last two are only in the footer. */
const SiteNav = () => {
  const { isSignedIn } = useAuth();
  return (
    <nav className="appbar-nav" aria-label="Primary">
      <NavLink to="/" end className={linkClass}>Home</NavLink>
      <NavLink to="/plan" className={linkClass}>Planner</NavLink>
      {isSignedIn && <NavLink to="/trips" className={linkClass}>My trips</NavLink>}
      <NavLink to="/system" className={wideLinkClass}>System</NavLink>
      <NavLink to="/engineering" className={wideLinkClass}>Engineering</NavLink>
    </nav>
  );
};

export default SiteNav;
