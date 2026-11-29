import React from 'react';

const Splash = () => (
  <div
    style={{
      height: '100dvh',
      display: 'grid',
      placeItems: 'center',
      background: 'var(--bg)',
      color: 'var(--accent)',
    }}
    role="status"
    aria-label="Loading Loopless"
  >
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <div className="spinner spinner-lg" />
      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted)' }}>Loading workspace…</span>
    </div>
  </div>
);

export default Splash;
