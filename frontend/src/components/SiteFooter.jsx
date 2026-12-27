import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import Logo from './Logo';

const SiteFooter = () => {
  const { isSignedIn } = useAuth();
  return (
    <footer className="site-footer">
      <Logo to="/" />
      <nav className="site-footer-links" aria-label="Footer">
        <Link to="/plan">Planner</Link>
        <Link to="/system">System</Link>
        <Link to="/engineering">Engineering</Link>
        {isSignedIn ? <Link to="/trips">My trips</Link> : <Link to="/sign-in">Sign in</Link>}
      </nav>
    </footer>
  );
};

export default SiteFooter;
