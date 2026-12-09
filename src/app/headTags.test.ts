import { describe, expect, it } from 'vitest';
import { SHARE, headTags, siteUrl } from './headTags';

describe('F16.6 head tags', () => {
  const tags = headTags('https://example.github.io/open-strings/');
  const meta = (key: string) =>
    tags.find((t) => t.attrs.name === key || t.attrs.property === key)?.attrs.content;

  it('has a description, Open Graph and Twitter tags', () => {
    expect(meta('description')).toBe(SHARE.description);
    expect(meta('og:title')).toBe('Open Strings');
    expect(meta('og:description')).toBe(SHARE.description);
    expect(meta('og:type')).toBe('website');
    expect(meta('og:url')).toBe('https://example.github.io/open-strings/');
    expect(meta('og:image:width')).toBe('1200');
    expect(meta('og:image:height')).toBe('630');
    expect(meta('twitter:card')).toBe('summary_large_image');
  });

  it('points the share image and the canonical link at absolute URLs', () => {
    expect(meta('og:image')).toBe('https://example.github.io/open-strings/og.png');
    expect(meta('twitter:image')).toBe(meta('og:image'));
    const canonical = tags.find((t) => t.attrs.rel === 'canonical');
    expect(canonical?.attrs.href).toBe('https://example.github.io/open-strings/');
  });

  it('has a 32 px favicon', () => {
    const icon = tags.find((t) => t.attrs.rel === 'icon' && t.attrs.sizes === '32x32');
    expect(icon?.attrs.href).toBe('/open-strings/icon-32.png');
  });
});

describe('siteUrl', () => {
  it('prefers an explicit URL, then the GitHub owner, then local preview', () => {
    expect(siteUrl({ VITE_SITE_URL: 'https://x.test/a/' }, '/open-strings/')).toBe(
      'https://x.test/a/',
    );
    expect(siteUrl({ GITHUB_REPOSITORY_OWNER: 'someone' }, '/open-strings/')).toBe(
      'https://someone.github.io/open-strings/',
    );
    expect(siteUrl({}, '/open-strings/')).toBe('http://localhost:4173/open-strings/');
  });

  it('adds the trailing slash an explicit URL leaves out, so relative links keep its path', () => {
    const site = siteUrl({ VITE_SITE_URL: 'https://x.test/a' }, '/open-strings/');
    expect(site).toBe('https://x.test/a/');
    expect(headTags(site).find((t) => t.attrs.property === 'og:image')!.attrs.content).toBe(
      'https://x.test/a/og.png',
    );
  });
});
