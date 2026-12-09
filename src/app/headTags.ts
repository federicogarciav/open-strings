// F16.6: what a shared link shows. Pure, so vite.config.ts can inject it and a test can read it.

export const SHARE = {
  title: 'Open Strings',
  description: 'Learn guitar theory and the fretboard in short daily lessons, on your phone.',
};

/** A tag for Vite's transformIndexHtml: only the fields used here. */
export type HeadTag = { tag: 'meta' | 'link'; attrs: Record<string, string>; injectTo: 'head' };

/**
 * Where the site lives. Links need an absolute URL. On GitHub Actions the owner names the Pages
 * site; a local build points at `vite preview`, which is where it would be opened.
 */
export function siteUrl(env: Record<string, string | undefined>, base: string): string {
  if (env.VITE_SITE_URL) return env.VITE_SITE_URL.replace(/\/?$/, '/');
  if (env.GITHUB_REPOSITORY_OWNER) return `https://${env.GITHUB_REPOSITORY_OWNER}.github.io${base}`;
  return `http://localhost:4173${base}`;
}

export function headTags(site: string): HeadTag[] {
  const base = new URL(site).pathname;
  const image = new URL('og.png', site).href;
  const meta = (key: 'name' | 'property', id: string, content: string): HeadTag => ({
    tag: 'meta',
    attrs: { [key]: id, content },
    injectTo: 'head',
  });
  const link = (attrs: Record<string, string>): HeadTag => ({
    tag: 'link',
    attrs,
    injectTo: 'head',
  });
  return [
    meta('name', 'description', SHARE.description),
    link({ rel: 'canonical', href: site }),
    link({ rel: 'icon', type: 'image/png', sizes: '32x32', href: `${base}icon-32.png` }),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', SHARE.title),
    meta('property', 'og:description', SHARE.description),
    meta('property', 'og:url', site),
    meta('property', 'og:image', image),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', 'A guitar neck on rosewood with the words Open Strings'),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:image', image),
  ];
}
