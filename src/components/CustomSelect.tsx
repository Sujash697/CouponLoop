import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface CustomSelectProps {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
}

export function CustomSelect({
  id,
  name,
  value,
  defaultValue = '',
  onChange,
  options,
  placeholder = 'Select…',
  disabled = false,
  required = false,
  ariaLabel,
  className = '',
  triggerClassName = '',
}: CustomSelectProps) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const listboxId = `${controlId}-listbox`;
  const isControlled = value !== undefined;

  const [internalValue, setInternalValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false,
  );
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedValue = isControlled ? value : internalValue;
  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === selectedValue),
    [options, selectedValue],
  );

  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const onChangeMedia = () => setIsMobile(media.matches);
    onChangeMedia();
    media.addEventListener('change', onChangeMedia);
    return () => media.removeEventListener('change', onChangeMedia);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (isMobile) return;
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, isMobile]);

  // Lock background scroll while mobile bottom sheet is open.
  useEffect(() => {
    if (!open || !isMobile) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isMobile]);

  // Reset uncontrolled state when a parent <form> resets.
  useEffect(() => {
    if (isControlled) return;
    const form = rootRef.current?.closest('form');
    if (!form) return;
    const handleReset = () => {
      setInternalValue(defaultValue);
      setOpen(false);
    };
    form.addEventListener('reset', handleReset);
    return () => form.removeEventListener('reset', handleReset);
  }, [isControlled, defaultValue]);

  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const optionEl = listRef.current.children[activeIndex] as HTMLElement | undefined;
    optionEl?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const choose = (opt: SelectOption) => {
    if (opt.disabled) return;
    if (!isControlled) setInternalValue(opt.value);
    onChange?.(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openMenu = () => {
    if (disabled) return;
    if (isMobile && typeof document !== 'undefined') {
      const dialogParent = rootRef.current?.closest('dialog');
      setPortalTarget((dialogParent as HTMLElement | null) ?? document.body);
    } else {
      setPortalTarget(null);
    }
    const idx = options.findIndex((opt) => opt.value === selectedValue && !opt.disabled);
    const fallback = options.findIndex((opt) => !opt.disabled);
    setActiveIndex(idx >= 0 ? idx : fallback);
    setOpen(true);
  };

  const moveActive = (step: 1 | -1) => {
    if (!options.length) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i += 1) {
      next = (next + step + options.length) % options.length;
      if (!options[next].disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      const first = options.findIndex((opt) => !opt.disabled);
      if (first >= 0) setActiveIndex(first);
    } else if (event.key === 'End') {
      event.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) {
          setActiveIndex(i);
          break;
        }
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (activeIndex >= 0 && options[activeIndex]) {
        choose(options[activeIndex]);
      }
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const hasSelection = Boolean(selectedOption && selectedOption.value !== '');

  const optionList = (
    <ul
      ref={listRef}
      id={listboxId}
      role="listbox"
      aria-label={ariaLabel}
      className={
        isMobile
          ? 'max-h-[58dvh] space-y-1 overflow-y-auto px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2'
          : 'custom-select-menu absolute left-0 right-0 top-[calc(100%+6px)] z-[80] max-h-64 overflow-y-auto rounded-[12px] border-2 border-line-dark bg-paper p-1.5 shadow-[0_14px_30px_-10px_rgba(42,27,20,0.24)]'
      }
    >
      {options.map((opt, index) => {
        const isSelected = opt.value === selectedValue;
        const isActive = index === activeIndex;
        return (
          <li
            key={opt.value}
            role="option"
            aria-selected={isSelected}
            aria-disabled={opt.disabled || undefined}
            onMouseEnter={() => {
              if (!opt.disabled && !isMobile) setActiveIndex(index);
            }}
            onMouseDown={(event) => {
              if (!isMobile) event.preventDefault();
            }}
            onClick={() => choose(opt)}
            className={[
              'flex items-center justify-between gap-2 rounded-[10px] px-3.5 transition-colors',
              isMobile ? 'min-h-[48px] py-3 text-[16px] active:scale-[0.99]' : 'min-h-[38px] py-2 text-[14px]',
              opt.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer',
              isSelected
                ? 'bg-tomato-soft font-bold text-tomato'
                : isActive
                  ? 'bg-cream-deep text-ink'
                  : 'text-ink hover:bg-cream-deep',
            ].join(' ')}
          >
            <span className="truncate">{opt.label}</span>
            {isSelected ? (
              <svg
                className="h-5 w-5 shrink-0 text-tomato"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            ) : null}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div ref={rootRef} className={['relative w-full', open && !isMobile ? 'z-[70]' : '', className].filter(Boolean).join(' ')}>
      {name ? (
        <input
          type="hidden"
          name={name}
          value={selectedValue}
          required={required}
        />
      ) : null}

      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={[
          'custom-select-trigger flex min-h-[46px] w-full items-center justify-between gap-2 rounded-[10px] border-2 px-3.5 py-2.5 text-left text-[16px] font-medium transition-colors sm:min-h-[42px] sm:text-[14px]',
          open ? 'border-marigold bg-paper shadow-[0_0_0_3px_rgba(242,177,52,0.22)]' : 'border-line bg-cream hover:border-line-dark',
          disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer',
          hasSelection || (selectedOption && selectedOption.value === '') ? 'text-ink' : 'text-[#8c7f72]',
          triggerClassName,
        ].filter(Boolean).join(' ')}
      >
        <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <svg
          className={[
            'h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150',
            open ? 'rotate-180 text-tomato' : '',
          ].join(' ')}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && !isMobile ? optionList : null}

      {open && isMobile && portalTarget
        ? createPortal(
            <div className="fixed inset-0 z-[140] flex items-end" role="presentation">
              <div
                className="mobile-sheet-backdrop absolute inset-0 bg-[#2A1B14]/45 backdrop-blur-[2px]"
                onClick={() => setOpen(false)}
              />
              <div className="mobile-sheet relative z-10 w-full rounded-t-[24px] border-t-2 border-line-dark bg-paper shadow-[0_-18px_40px_-14px_rgba(42,27,20,0.35)]">
                <div className="flex justify-center pt-2.5">
                  <span className="h-1.5 w-11 rounded-full bg-line-dark" aria-hidden="true" />
                </div>
                <div className="flex items-center justify-between border-b border-dashed border-line px-4 pb-3 pt-2">
                  <p className="font-heading text-[18px] font-extrabold text-ink">
                    {ariaLabel || placeholder || 'Choose an option'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-cream text-[20px] font-bold text-ink-muted"
                    aria-label="Close options"
                  >
                    ×
                  </button>
                </div>
                {optionList}
              </div>
            </div>,
            portalTarget,
          )
        : null}
    </div>
  );
}
