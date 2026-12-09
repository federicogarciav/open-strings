import { FOCUS_RING } from './Button';
import { useReducedMotion } from './motion';

type SwitchProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** An on/off setting: the label on the left, the track on the right, the whole row tappable. */
export function Switch({ label, checked, onChange }: SwitchProps) {
  // The app setting, not just the phone's: CSS only sees the phone's.
  const animate = useReducedMotion() ? '' : 'duration-(--dur-base) ease-(--ease-out)';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-ui text-left text-body font-medium text-text ${FOCUS_RING}`}
    >
      {label}
      <span
        aria-hidden="true"
        className={`relative h-7 w-12 shrink-0 rounded-full border ${animate && `transition-colors ${animate}`} ${
          checked ? 'border-text bg-text' : 'border-border bg-surface-2'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-[22px] rounded-full ${animate && `transition-transform ${animate}`} ${
            checked ? 'translate-x-5 bg-on-primary' : 'bg-muted'
          }`}
        />
      </span>
    </button>
  );
}
