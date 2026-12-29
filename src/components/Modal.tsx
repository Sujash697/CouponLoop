import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
}

export function Modal({ open, title, onClose, children, actions }: ModalProps) {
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
      className="m-auto w-[min(92vw,32rem)] rounded-[8px] border-2 border-line-dark bg-paper p-0 text-ink shadow-[6px_8px_0_rgba(43,33,24,0.18)] backdrop:bg-[#2b2118]/40"
      aria-labelledby="modal-title"
      onClick={(e) => {
        // Close when clicking the backdrop (the dialog element itself)
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="modal-title" className="font-heading text-2xl font-bold text-ink">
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
        {actions ? <div className="mt-6 flex flex-wrap justify-end gap-3">{actions}</div> : (
          <div className="mt-6 flex justify-end">
            <Button variant="secondary" onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    </dialog>
  );
}
