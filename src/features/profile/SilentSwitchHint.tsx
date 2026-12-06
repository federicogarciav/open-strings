/** Section 6: the iPhone silent switch mutes Web Audio, and nothing tells you so. */
export function SilentSwitchHint() {
  return (
    <p className="text-body text-muted">
      No sound on an iPhone? Check the silent switch on the side: it mutes web apps like this one,
      even with the volume up.
    </p>
  );
}
