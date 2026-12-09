import { useEffect, useRef, useState } from 'react';
import { IconButton } from './IconButton';
import { CloseIcon } from './icons';
import { useMotionAttr } from './motion';

export type ToastTone = 'info' | 'success' | 'error';

type ToastProps = {
  message: string;
  tone?: ToastTone;
  onDismiss?: () => void;
  /** Milliseconds before onDismiss is called on its own. */
  duration?: number;
  /** A button the message offers, such as Reload. */
  action?: { label: string; onClick: () => void };
};

/** --dur-base: how long a timed-out toast takes to fade. */
const EXIT_MS = 180;

const BORDER: Record<ToastTone, string> = {
  info: 'border-text',
  success: 'border-success',
  error: 'border-error',
};

export function Toast({ message, tone = 'info', onDismiss, duration, action }: ToastProps) {
  const motion = useMotionAttr();

  // The latest callback, read when the timer fires: a parent re-rendering with a fresh arrow
  // must not restart the countdown, or a busy screen would keep the toast up for good.
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  });
  const canDismiss = onDismiss !== undefined;

  // F16.7: a toast that times out fades for its last EXIT_MS; a tap on Dismiss is instant.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (duration === undefined || !canDismiss) return;
    const fade = setTimeout(() => setLeaving(true), Math.max(0, duration - EXIT_MS));
    const timer = setTimeout(() => dismissRef.current?.(), duration);
    return () => {
      clearTimeout(fade);
      clearTimeout(timer);
    };
  }, [duration, canDismiss]);

  return (
    <div
      data-testid="toast"
      data-motion={motion}
      // Errors interrupt; everything else waits for a pause.
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex min-h-12 items-center gap-2 rounded-ui border bg-surface py-1 pr-1 pl-4 text-body text-text ${BORDER[tone]} ${
        motion !== 'full'
          ? ''
          : leaving
            ? 'animate-[sink-out_var(--dur-base)_var(--ease-out)_forwards]'
            : 'animate-[rise-in_var(--dur-base)_var(--ease-out)]'
      }`}
    >
      <span className="flex-1">{message}</span>
      {action && (
        <button
          type="button"
          className="min-h-11 min-w-11 px-2 font-semibold underline"
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
      {onDismiss && (
        <IconButton label="Dismiss" onClick={onDismiss}>
          <CloseIcon size={20} />
        </IconButton>
      )}
    </div>
  );
}
