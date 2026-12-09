import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconButton } from './IconButton';
import { CloseIcon } from './icons';
import { useMotionAttr } from './motion';

/** --dur-base: how long the sheet takes to slide out. */
const EXIT_MS = 180;

type SheetProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * Bottom sheet on the native modal <dialog>: the browser makes the page behind inert, keeps focus
 * inside, closes on Escape and hands focus back to the opener.
 */
export function Sheet({ open, title, onClose, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const motion = useMotionAttr();

  // Stays mounted while closed: close() is what hands focus back to the opener.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      delete dialog.dataset.closing;
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (!dialog.open) return;
    if (motion !== 'full') return dialog.close();
    // F16.7: slide out first. A timer, not animationend: CSS may turn the animation off.
    dialog.dataset.closing = '';
    const timer = setTimeout(() => {
      delete dialog.dataset.closing;
      dialog.close();
    }, EXIT_MS);
    return () => clearTimeout(timer);
  }, [open, motion]);

  return (
    // The backdrop tap is a pointer shortcut only: keyboard users close with Escape (onCancel) or
    // the Close button, so the dialog itself needs no key handler.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape: let React's state close it, so `open` stays the single source of truth.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the <dialog> itself (not the panel inside it) is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-0 h-auto max-h-none w-auto max-w-none bg-transparent p-0 text-text backdrop:bg-text/45"
    >
      <div
        data-testid="sheet-panel"
        data-motion={motion}
        className={`absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-ui border-t border-text bg-surface pt-2 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] pb-[max(1rem,env(safe-area-inset-bottom))] ${
          motion === 'full' ? 'animate-[rise-in_var(--dur-slow)_var(--ease-out)]' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-heading">
            {title}
          </h2>
          <IconButton label="Close" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className="flex flex-col gap-3 pt-2">{children}</div>
      </div>
    </dialog>
  );
}
