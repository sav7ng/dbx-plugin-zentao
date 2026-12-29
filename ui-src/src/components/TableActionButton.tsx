import React from 'react';
import { Tooltip } from 'antd';

export type TableActionTone = 'default' | 'primary' | 'success' | 'warning' | 'danger';

export interface TableActionButtonProps {
  icon: React.ReactNode;
  label?: string;
  tooltip?: string;
  tone?: TableActionTone;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export const TableActionGroup: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="zt-action-group">{children}</div>
);

export const TableActionButton = React.forwardRef<HTMLButtonElement, TableActionButtonProps>(
  ({ icon, label, tooltip, tone = 'default', onClick, disabled, ariaLabel }, ref) => {
    const classes = [
      'zt-action-btn',
      label ? 'zt-action-btn--labeled' : '',
      tone !== 'default' ? `zt-action-btn--${tone}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const btn = (
      <button
        ref={ref}
        type="button"
        className={classes}
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel || tooltip || label}
      >
        <span className="zt-action-btn-icon">{icon}</span>
        {label ? <span>{label}</span> : null}
      </button>
    );

    if (tooltip) {
      return <Tooltip title={tooltip}>{btn}</Tooltip>;
    }
    return btn;
  },
);

TableActionButton.displayName = 'TableActionButton';
