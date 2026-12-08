import { Button } from '../ui';

/** Shown when Jam's chunk does not arrive. React keeps a failed lazy load, so only a reload retries. */
export function JamFailed() {
  return (
    <main className="flex flex-col items-start gap-4 px-4 pt-8">
      <h1 className="text-title leading-tight">Jam didn't load</h1>
      <p className="text-body text-muted">Check your connection and reload.</p>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </main>
  );
}
