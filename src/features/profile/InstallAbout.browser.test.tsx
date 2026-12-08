import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../index.css';
import { OVERDRIVE_ATTRIBUTION, SAMPLE_ATTRIBUTION } from '../../audio';
import { usePwaStore, type InstallPrompt } from '../../pwa';
import { smallTapTargets } from '../../ui/testing/tapTargets';
import { About } from './About';
import { InstallHint } from './InstallHint';
import { ProfileScreen } from './ProfileScreen';

// docs/PLAN.md F15.2.

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15';
const agent = (value: string) =>
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => value });

beforeEach(() => usePwaStore.setState({ installPrompt: null }));

afterEach(() => {
  // Back to the browser's own getter on the prototype.
  delete (navigator as unknown as { userAgent?: string }).userAgent;
  vi.restoreAllMocks();
});

describe('About', () => {
  it('shows the sample attribution from F4.1 on the Profile screen', async () => {
    const screen = await render(<ProfileScreen />);
    const about = screen.getByRole('region', { name: 'About' });

    await expect
      .element(
        about.getByText(
          'Guitar samples: tonejs-instruments by Nicholaus Brosowsky (source: Karoryfer Samples), CC BY 3.0.',
        ),
      )
      .toBeVisible();
    await expect.element(about.getByText(OVERDRIVE_ATTRIBUTION.text)).toBeVisible();
  });

  it('does not claim a license for the libraries, which are not all MIT', async () => {
    const screen = await render(<About />);

    await expect
      .element(screen.getByText('Open Strings is MIT licensed.', { exact: true }))
      .toBeVisible();
  });

  it('credits each sound once on Profile, not under Settings too', async () => {
    const screen = await render(<ProfileScreen />);
    await expect.element(screen.getByRole('region', { name: 'Settings' })).toBeVisible();

    for (const { text } of [SAMPLE_ATTRIBUTION, OVERDRIVE_ATTRIBUTION]) {
      expect(screen.getByText(text, { exact: false }).elements()).toHaveLength(1);
    }
  });

  it('links the sources and licenses, in new tabs so the app stays open', async () => {
    const screen = await render(<About />);
    const links = screen.getByRole('link').elements() as HTMLAnchorElement[];

    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      SAMPLE_ATTRIBUTION.repoUrl,
      SAMPLE_ATTRIBUTION.licenseUrl,
      OVERDRIVE_ATTRIBUTION.sourceUrl,
      OVERDRIVE_ATTRIBUTION.licenseUrl,
      'https://openfontlicense.org/',
      `${import.meta.env.BASE_URL}licenses.txt`,
    ]);
    expect(links.map((a) => a.target)).toEqual(links.map(() => '_blank'));
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

describe('install hint', () => {
  it('tells an iPhone to use Share, then Add to Home Screen', async () => {
    agent(IPHONE);
    const screen = await render(<InstallHint />);

    await expect.element(screen.getByText(/Share, then Add to Home Screen/)).toBeVisible();
  });

  it('offers the browser prompt where there is one', async () => {
    const prompt = vi.fn(async () => {});
    usePwaStore.setState({ installPrompt: { prompt } as unknown as InstallPrompt });
    const screen = await render(<InstallHint />);

    await screen.getByRole('button', { name: 'Install app' }).click();

    expect(prompt).toHaveBeenCalledOnce();
    // The browser lets a prompt be shown once.
    await expect
      .element(screen.getByRole('button', { name: 'Install app' }))
      .not.toBeInTheDocument();
  });

  it('says nothing in a browser that cannot install', async () => {
    const screen = await render(<InstallHint />);

    expect(screen.container.textContent).toBe('');
  });

  it('says nothing in the installed app on older iOS', async () => {
    agent(IPHONE);
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    const screen = await render(<InstallHint />);

    expect(screen.container.textContent).toBe('');
    delete (navigator as unknown as { standalone?: boolean }).standalone;
  });

  it('says nothing in the installed app', async () => {
    agent(IPHONE);
    const real = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      query === '(display-mode: standalone)' ? ({ matches: true } as MediaQueryList) : real(query),
    );
    const screen = await render(<InstallHint />);

    expect(screen.container.textContent).toBe('');
  });
});
