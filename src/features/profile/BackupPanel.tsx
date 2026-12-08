import { useRef, useState } from 'react';
import {
  backupFileName,
  currentStorage,
  eraseAll,
  exportBackup,
  hydrateStores,
  importBackup,
} from '../../storage';
import { Button, Docked, Sheet, Toast, type ToastTone } from '../../ui';

type Notice = { message: string; tone: ToastTone };

/** Hands `text` to the browser as a file download. */
function download(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoked after the click has started the download, not before.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Profile > Backup (docs/PLAN.md F5.3): export, import and a confirmed reset. */
export function BackupPanel() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirming, setConfirming] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const exportFile = async () => {
    const { adapter, clock } = currentStorage();
    const backup = await exportBackup(adapter, clock);
    download(JSON.stringify(backup, null, 2), backupFileName(clock()));
  };

  const importFile = async (file: File) => {
    const { adapter, clock } = currentStorage();
    const result = await importBackup(adapter, await file.text(), clock);
    if (result.ok) await hydrateStores();
    setNotice(
      result.ok
        ? { message: 'Backup restored.', tone: 'success' }
        : { message: result.message, tone: 'error' },
    );
  };

  const reset = async () => {
    setConfirming(false);
    await eraseAll(currentStorage().adapter);
    await hydrateStores();
    setNotice({ message: 'Everything was erased.', tone: 'info' });
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-muted">
        Your progress lives on this phone only. Export a backup file to keep it safe or move it to
        another device.
      </p>
      <Button variant="secondary" onClick={() => void exportFile()}>
        Export progress
      </Button>
      {/* The real file picker, kept out of sight and opened by the Import button. */}
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so picking the same file again still fires a change.
          event.target.value = '';
          if (file) void importFile(file);
        }}
      />
      <Button variant="secondary" onClick={() => fileInput.current?.click()}>
        Import progress
      </Button>
      <Button variant="ghost" onClick={() => setConfirming(true)}>
        Reset everything
      </Button>
      {notice && (
        // In the shell's dock: it shows wherever the page is scrolled, and stacks under the update
        // toast instead of hiding behind it.
        <Docked>
          <div className="mx-auto max-w-xl px-3 pb-2">
            <Toast message={notice.message} tone={notice.tone} onDismiss={() => setNotice(null)} />
          </div>
        </Docked>
      )}
      <Sheet open={confirming} title="Reset everything?" onClose={() => setConfirming(false)}>
        <p className="text-body">
          This erases your progress, XP, streak, review items and settings on this phone. Export a
          backup first if you might want them back.
        </p>
        <Button onClick={() => void reset()}>Erase everything</Button>
        <Button variant="secondary" onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      </Sheet>
    </div>
  );
}
