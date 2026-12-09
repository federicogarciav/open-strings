import { PAGE, useTitle } from '../../ui';
import { About } from './About';
import { BackupPanel } from './BackupPanel';
import { InstallHint } from './InstallHint';
import { SettingsPanel } from './SettingsPanel';
import { StatsPanel } from './StatsPanel';

// Stats are docs/PLAN.md F10.3; settings and backup are F5.3.
export function ProfileScreen() {
  useTitle('Profile');
  return (
    <main className={`${PAGE} gap-2`}>
      <h1 className="text-title leading-tight">Profile</h1>
      <InstallHint />
      <section aria-labelledby="profile-stats" className="mt-6 flex flex-col gap-4">
        <h2 id="profile-stats" className="text-heading">
          Stats
        </h2>
        <StatsPanel />
      </section>
      <section aria-labelledby="profile-settings" className="mt-8 flex flex-col gap-4">
        <h2 id="profile-settings" className="text-heading">
          Settings
        </h2>
        <SettingsPanel />
      </section>
      <section aria-labelledby="profile-backup" className="mt-8 flex flex-col gap-4">
        <h2 id="profile-backup" className="text-heading">
          Backup
        </h2>
        <BackupPanel />
      </section>
      <section aria-labelledby="profile-about" className="mt-8 flex flex-col gap-4">
        <h2 id="profile-about" className="text-heading">
          About
        </h2>
        <About />
      </section>
    </main>
  );
}
