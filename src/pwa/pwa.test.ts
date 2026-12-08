import { beforeEach, describe, expect, it, vi } from 'vitest';
import { captureInstallPrompt, isIos, usePwaStore, watchUpdates } from './index';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const PIXEL = 'Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 Chrome/140';

beforeEach(() => usePwaStore.setState({ reload: null, installPrompt: null }));

describe('isIos', () => {
  it.each([
    ['an iPhone', IPHONE, 5, true],
    ['an iPad asking for desktop sites', IPAD_DESKTOP, 5, true],
    ['a Mac', IPAD_DESKTOP, 0, false],
    ['an Android phone', PIXEL, 5, false],
  ])('%s: %s', (_, userAgent, touchPoints, expected) => {
    expect(isIos(userAgent, touchPoints)).toBe(expected);
  });
});

describe('captureInstallPrompt', () => {
  it('keeps the prompt for later and stops the browser showing its own', () => {
    const target = new EventTarget();
    captureInstallPrompt(target);
    const event = new Event('beforeinstallprompt', { cancelable: true });
    const prevent = vi.spyOn(event, 'preventDefault');

    target.dispatchEvent(event);

    expect(prevent).toHaveBeenCalled();
    expect(usePwaStore.getState().installPrompt).toBe(event);
  });

  it('forgets the prompt once the app is installed', () => {
    const target = new EventTarget();
    captureInstallPrompt(target);
    target.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));

    target.dispatchEvent(new Event('appinstalled'));

    expect(usePwaStore.getState().installPrompt).toBeNull();
  });
});

describe('watchUpdates', () => {
  /** Stands in for registerSW: hands back the callbacks it was given. */
  const setup = () => {
    const update = vi.fn(async () => {});
    const reloadPage = vi.fn();
    let sw!: { onNeedRefresh: () => void; onNeedReload: () => void };
    watchUpdates((options) => {
      sw = options;
      return update;
    }, reloadPage);
    return { sw, update, reloadPage };
  };

  it('offers nothing until a new version is waiting, then switches to it on request', () => {
    const { sw, update } = setup();
    expect(usePwaStore.getState().reload).toBeNull();

    sw.onNeedRefresh();
    expect(update).not.toHaveBeenCalled();
    usePwaStore.getState().reload!();

    expect(update).toHaveBeenCalledOnce();
  });

  it('reloads once the new version takes over, if this tab asked for it', () => {
    const { sw, reloadPage } = setup();
    sw.onNeedRefresh();
    usePwaStore.getState().reload!();

    sw.onNeedReload();

    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('never reloads a tab that did not ask, and offers it the reload instead', () => {
    const { sw, update, reloadPage } = setup();
    sw.onNeedRefresh();
    usePwaStore.setState({ reload: null }); // dismissed here, then another tab reloaded

    sw.onNeedReload();
    expect(reloadPage).not.toHaveBeenCalled();
    usePwaStore.getState().reload!();

    expect(reloadPage).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
  });
});
