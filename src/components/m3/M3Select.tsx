import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface M3SelectOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
}

interface M3SelectProps {
  id?: string;
  value: string;
  options: M3SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  variant?: 'outlined' | 'filled' | 'compact' | 'ghost';
  align?: 'left' | 'right';
  className?: string;
  disabled?: boolean;
}

export const M3Select: React.FC<M3SelectProps> = ({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = 'Auswählen …',
  variant = 'outlined',
  align = 'left',
  className = '',
  disabled = false,
}) => {
  const autoId = useId();
  const triggerId = id || `m3-select-${autoId}`;
  const listId = `m3-listbox-${autoId}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value && !o.disabled)
    )
  );

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 220 && rect.top > spaceBelow);
      const currentIdx = options.findIndex((o) => o.value === value && !o.disabled);
      setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
    }
    setOpen((v) => !v);
  };

  const commit = (opt: M3SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleOpen();
      }
      return;
    }

    const enabledIndices = options
      .map((o, i) => (o.disabled ? -1 : i))
      .filter((i) => i >= 0);
    if (enabledIndices.length === 0) return;

    const pos = enabledIndices.indexOf(activeIndex);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(enabledIndices[(pos + 1) % enabledIndices.length]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(enabledIndices[0]);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(enabledIndices[enabledIndices.length - 1]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const chosen = options[activeIndex];
      if (chosen && !chosen.disabled) commit(chosen);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false);
    }
  };

  const variantClasses: Record<NonNullable<M3SelectProps['variant']>, string> = {
    outlined:
      'w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] px-4 py-2.5 text-sm text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)]',
    filled:
      'w-full rounded-2xl bg-[var(--m3-surface-container-high)] px-4 py-2.5 text-sm text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)]',
    compact:
      'rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] px-3 py-2 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)]',
    ghost:
      'rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)]',
  };

  return (
    <div ref={rootRef} className={`relative ${variant === 'outlined' || variant === 'filled' ? 'w-full' : 'inline-block'} ${className}`}>
      <button
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={toggleOpen}
        onKeyDown={handleKeyDown}
        className={`m3-transition inline-flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${variantClasses[variant]} ${
          open ? 'ring-2 ring-[var(--m3-primary)] border-transparent' : ''
        }`}
      >
        <span className={`truncate ${selected ? '' : 'text-[var(--m3-on-surface-variant)]'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)] m3-transition ${
            open ? 'rotate-180 text-[var(--m3-primary)]' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={triggerId}
          className={`m3-animate-menu no-scrollbar absolute z-50 min-w-[10rem] max-h-64 overflow-y-auto rounded-2xl border border-[var(--m3-outline-variant)]/70 bg-[var(--m3-surface-container-low)] p-1.5 shadow-xl ${
            variant === 'outlined' || variant === 'filled' ? 'w-full' : 'w-max max-w-[16rem]'
          } ${openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                aria-disabled={opt.disabled}
                onMouseEnter={() => {
                  if (!opt.disabled) setActiveIndex(idx);
                }}
                onClick={() => commit(opt)}
                className={`m3-transition flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm select-none ${
                  opt.disabled
                    ? 'opacity-40 cursor-not-allowed'
                    : 'cursor-pointer'
                } ${
                  isSelected
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] font-semibold'
                    : isActive
                      ? 'bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface)]'
                      : 'text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)]'
                }`}
              >
                <div className="min-w-0">
                  <span className="block truncate">{opt.label}</span>
                  {opt.hint && (
                    <span className="block text-[0.7rem] text-[var(--m3-on-surface-variant)] truncate">
                      {opt.hint}
                    </span>
                  )}
                </div>
                {isSelected && (
                  <Check className="h-4 w-4 shrink-0 text-[var(--m3-primary)]" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
