import React from 'react';

export const FilterToolbar: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <div className="zt-filter-toolbar">{children}</div>;
};
