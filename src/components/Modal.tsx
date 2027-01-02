import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}

export function Modal({ open, title, onClose, children, actions, wide = false }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      className={[
        'modal-sheet-dialog m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-[24px] border-x-0 border-b-0 border-t-2 border-line-dark bg-paper p-0 text-ink shadow-[0_-16px_40px_-12px_rgba(43,33,24,0.3)] backdrop:bg-[#2b2118]/45 backdrop:backdrop-blur-[2px] sm:m-auto sm:max-h-[90dvh] sm:rounded-[14px] sm:border-2 sm:shadow-[6px_8px_0_rgba(43,33,24,0.18)]',
        wide ? 'sm:w-[min(94vw,42rem)]' : 'sm:w-[min(92vw,32rem)]',
      ].join(' ')}
      aria-labelledby="modal-title"
      onClick={(e) => {
        // Close when clicking the backdrop (the dialog element itself)
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
        <span className="h-1.5 w-11 rounded-full bg-line-dark" />
      </div>
      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="modal-title" className="font-heading text-xl font-bold text-ink sm:text-2xl">
            {title}
          </h2>
          <Button
            variant="ghost"
            onClick={onClose}
            className="h-10 min-h-10 w-10 rounded-full p-0 text-[20px] leading-none text-ink-muted hover:bg-cream-deep hover:text-ink"
            aria-label="Close"
          >
            ×
          </Button>
        </div>
        <div className="mt-4 text-[15px] leading-relaxed text-ink">{children}</div>
        {actions ? <div className="mt-6 flex flex-wrap justify-end gap-2.5 sm:gap-3">{actions}</div> : (
          <div className="mt-6 flex justify-end">
            <Button variant="secondary" onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    </dialog>
  );
}
