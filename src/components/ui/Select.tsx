import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  dotColor?: string;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  menuClassName?: string;
  ariaLabel?: string;
}

export const Select: React.FC<SelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  disabled = false,
  size = 'md',
  className = '',
  menuClassName = '',
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    minWidth: number;
    maxHeight: number;
    openUpward: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((o) => o.value === value) ?? null;

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 4;
    const desiredMaxHeight = 260;
    const spaceBelow = window.innerHeight - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const openUpward = spaceBelow < 160 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      120,
      Math.min(desiredMaxHeight, openUpward ? spaceAbove : spaceBelow)
    );

    // Clamp left so menu never overflows right edge of window
    const minWidth = Math.max(rect.width, 150);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - minWidth - 8));

    setMenuPos({
      top: openUpward ? rect.top - gap : rect.bottom + gap,
      left,
      minWidth,
      maxHeight,
      openUpward,
    });
  };

  useLayoutEffect(() => {
    if (open) {
      updatePosition();
      const activeIdx = options.findIndex((o) => o.value === value && !o.disabled);
      setHighlightedIdx(activeIdx >= 0 ? activeIdx : options.findIndex((o) => !o.disabled));
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleResize = () => updatePosition();
    const handleScroll = (e: Event) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      updatePosition();
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => {
        for (let step = 1; step <= options.length; step++) {
          const next = (prev + step) % options.length;
          if (!options[next]?.disabled) return next;
        }
        return prev;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => {
        for (let step = 1; step <= options.length; step++) {
          const next = (prev - step + options.length) % options.length;
          if (!options[next]?.disabled) return next;
        }
        return prev;
      });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[highlightedIdx];
      if (opt && !opt.disabled) {
        onChange(opt.value);
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  const triggerSizing =
    size === 'sm'
      ? 'h-7 px-2 text-[11px] rounded-md'
      : 'h-8 px-2.5 text-[12px] rounded-md';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between gap-2 border text-left transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50 ${triggerSizing} ${className}`}
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: open ? '#fc6d26' : 'var(--border-default)',
          color: selectedOption ? 'var(--text-primary)' : 'var(--text-muted)',
        }}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          {selectedOption?.dotColor && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: selectedOption.dotColor }}
            />
          )}
          <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#fc6d26] opacity-100' : ''
          }`}
        />
      </button>

      {open &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            className={`fixed z-[80] overflow-y-auto rounded-lg border p-1 shadow-xl ${menuClassName}`}
            style={{
              top: menuPos.openUpward ? undefined : menuPos.top,
              bottom: menuPos.openUpward ? window.innerHeight - menuPos.top : undefined,
              left: menuPos.left,
              minWidth: menuPos.minWidth,
              maxWidth: 'min(380px, calc(100vw - 16px))',
              maxHeight: menuPos.maxHeight,
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
            }}
          >
            {options.length === 0 ? (
              <div className="px-2.5 py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                No options available
              </div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIdx;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onClick={() => {
                      if (opt.disabled) return;
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                    style={{
                      backgroundColor: isSelected
                        ? 'var(--accent-soft)'
                        : isHighlighted
                          ? 'var(--bg-hover)'
                          : 'transparent',
                      color: isSelected ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {opt.dotColor && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: opt.dotColor }}
                        />
                      )}
                      <div className="min-w-0">
                        <div className={`truncate ${isSelected ? 'font-semibold' : 'font-normal'}`}>
                          {opt.label}
                        </div>
                        {opt.description && (
                          <div
                            className="truncate text-[10px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {opt.description}
                          </div>
                        )}
                      </div>
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#fc6d26]" />}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
};
