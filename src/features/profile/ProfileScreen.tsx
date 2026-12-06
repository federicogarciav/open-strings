import { SilentSwitchHint } from './SilentSwitchHint';

// Placeholder until the Profile feature is built (docs/PLAN.md section 12). The settings themselves
// come in F5.3; for now the section holds the sound hint.
export function ProfileScreen() {
  return (
    <main className="flex flex-col gap-2 px-5 pt-8 pb-6">
      <p className="text-caption font-semibold tracking-[0.12em] text-gold-text uppercase">
        Open Strings
      </p>
      <h1 className="text-title leading-tight">Profile</h1>
      <p className="text-body text-muted">Stats, settings and credits. Coming soon.</p>
      <section aria-labelledby="profile-settings" className="mt-6 flex flex-col gap-2">
        <h2 id="profile-settings" className="text-heading">
          Settings
        </h2>
        <SilentSwitchHint />
      </section>
    </main>
  );
}
