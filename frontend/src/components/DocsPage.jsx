import React from 'react';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import AppBar from './AppBar';
import Logo from './Logo';
import SiteNav from './SiteNav';
import SiteFooter from './SiteFooter';
import '../pages/Docs.css';

/** Shared frame for the System and Engineering pages. */
const DocsPage = ({ title, lead, children }) => (
  <div className="page-shell">
    <AppBar
      left={(
        <>
          <Logo to="/" />
          <span className="nav-divider" aria-hidden="true" />
          <SiteNav />
        </>
      )}
      right={(
        <Link to="/plan" className="btn btn-primary btn-sm docs-cta">
          <Compass size={14} strokeWidth={1.5} />
          <span>Open Planner</span>
        </Link>
      )}
    />
    <div className="page-scroll">
      <div className="docs">
        <main>
          <h1>{title}</h1>
          <p className="docs-lead">{lead}</p>
          {children}
        </main>
        <SiteFooter />
      </div>
    </div>
  </div>
);

export default DocsPage;
