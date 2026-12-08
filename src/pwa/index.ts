import { create } from 'zustand';

// What the installed app knows about itself (docs/PLAN.md F15). main.tsx feeds it from the browser.

/** Chrome's install prompt event, which TypeScript's DOM types don't have. */
export type InstallPrompt = Event & { prompt(): Promise<unknown> };

export const usePwaStore = create<{
  /** Set once a new version is waiting; calling it switches to that version and reloads. */
  reload: (() => void) | null;
  installPrompt: InstallPrompt | null;
}>(() => ({ reload: null, installPrompt: null }));

type RegisterWorker = (options: {
  onNeedRefresh: () => void;
  onNeedReload: () => void;
}) => () => Promise<void>;

/**
 * Registers the service worker and feeds `reload`. A new version taking over fires in every open
 * tab, so only the tab that asked reloads by itself; the others get the offer and keep their lesson.
 */
export function watchUpdates(
  register: RegisterWorker,
  reloadPage: () => void = () => window.location.reload(),
): void {
  let asked = false;
  const update = register({
    onNeedRefresh: () =>
      usePwaStore.setState({
        reload: () => {
          asked = true;
          void update();
        },
      }),
    onNeedReload: () => (asked ? reloadPage() : usePwaStore.setState({ reload: reloadPage })),
  });
}

/** The browser offers its prompt once, at startup, so it is kept for Profile's button. */
export function captureInstallPrompt(target: EventTarget = window): void {
  target.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    usePwaStore.setState({ installPrompt: event as InstallPrompt });
  });
  target.addEventListener('appinstalled', () => usePwaStore.setState({ installPrompt: null }));
}

/** iPadOS asks for desktop sites, so it calls itself a Mac; only the touch screen gives it away. */
export const isIos = (
  userAgent: string = navigator.userAgent,
  touchPoints: number = navigator.maxTouchPoints,
): boolean =>
  /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && touchPoints > 1);

/** Opened from the home screen. `navigator.standalone` is how older iOS says it. */
export const isInstalled = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
