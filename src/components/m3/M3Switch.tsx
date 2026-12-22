import React from 'react';
import { Check, X } from 'lucide-react';

interface M3SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  label?: string;
  description?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** Compact inline pill without full-width row padding */
  inline?: boolean;
}

export const M3Switch: React.FC<M3SwitchProps> = ({
  checked,
  onChange,
  id,
  label,
  description,
  ariaLabel,
  disabled = false,
  inline = false,
}) => {
  const toggle = () => {
    if (!disabled) onChange(!checked);
  };

  const control = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label}
      disabled={disabled}
      onClick={toggle}
      className={`m3-switch relative inline-flex h-8 w-[52px] shrink-0 items-center rounded-full border-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--m3-primary)] disabled:opacity-40 disabled:cursor-not-allowed ${
        checked
          ? 'bg-[var(--m3-primary)] border-[var(--m3-primary)]'
          : 'bg-[var(--m3-surface-container-highest)] border-[var(--m3-outline)]'
      }`}
    >
      <span
        className={`m3-switch-thumb flex items-center justify-center rounded-full shadow-xs ${
          checked
            ? 'h-6 w-6 translate-x-[20px] bg-[var(--m3-on-primary)] text-[var(--m3-primary)]'
            : 'h-4 w-4 translate-x-1 bg-[var(--m3-outline)] text-[var(--m3-surface-container-highest)]'
        }`}
      >
        {checked ? (
          <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
        ) : (
          <X className="h-2.5 w-2.5 stroke-[2.5]" aria-hidden="true" />
        )}
      </span>
    </button>
  );

  if (inline || (!label && !description)) {
    return (
      <div className="inline-flex items-center gap-3">
        {control}
        {label && (
          <span
            onClick={toggle}
            className="text-sm font-medium text-[var(--m3-on-surface)] cursor-pointer select-none"
          >
            {label}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      onClick={toggle}
      className={`flex items-center justify-between gap-4 py-3.5 ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <div className="min-w-0">
        {label && <p className="text-sm font-semibold text-[var(--m3-on-surface)]">{label}</p>}
        {description && (
          <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)] leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <div onClick={(e) => e.stopPropagation()}>{control}</div>
    </div>
  );
};
