import { OVERDRIVE_ATTRIBUTION, SAMPLE_ATTRIBUTION } from '../../audio';

// docs/PLAN.md F15.2: whose sounds, fonts and code the app is made of.

// A new tab, so the installed app (which has no back button) stays where it was.
function Out({ href, children }: { href: string; children: string }) {
  return (
    <a
      className="mr-4 inline-flex min-h-11 min-w-11 items-center underline"
      href={href}
      target="_blank"
      rel="noreferrer"
    >
      {children}
    </a>
  );
}

export function About() {
  return (
    <div className="flex flex-col gap-3 text-body">
      <div>
        <p>{SAMPLE_ATTRIBUTION.text}</p>
        <Out href={SAMPLE_ATTRIBUTION.repoUrl}>Sample source</Out>
        <Out href={SAMPLE_ATTRIBUTION.licenseUrl}>Sample license</Out>
      </div>
      <div>
        <p>{OVERDRIVE_ATTRIBUTION.text}</p>
        <Out href={OVERDRIVE_ATTRIBUTION.sourceUrl}>Overdrive source</Out>
        <Out href={OVERDRIVE_ATTRIBUTION.licenseUrl}>Overdrive license</Out>
      </div>
      <div>
        <p>Fonts: Libre Caslon Text and Instrument Sans, SIL Open Font License 1.1.</p>
        <Out href="https://openfontlicense.org/">Font license</Out>
      </div>
      <div>
        <p>Open Strings is MIT licensed.</p>
        {/* Written by the build (vite.config.ts), so the dev server has no copy. */}
        <Out href={`${import.meta.env.BASE_URL}licenses.txt`}>Library licenses</Out>
      </div>
    </div>
  );
}
