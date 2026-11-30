import React from 'react';

const EmptyState = ({ icon: Icon, title, children, action }) => (
  <div className="empty-state">
    {Icon && (
      <div className="empty-icon" aria-hidden="true">
        <Icon size={20} strokeWidth={1.75} />
      </div>
    )}
    <h3>{title}</h3>
    {children && <p>{children}</p>}
    {action}
  </div>
);

export default EmptyState;
