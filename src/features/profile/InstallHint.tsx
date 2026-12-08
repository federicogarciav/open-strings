import { isInstalled, isIos, usePwaStore } from '../../pwa';
import { Button, Card } from '../../ui';

/** How to put the app on the home screen (docs/PLAN.md F15.2). Nothing once it is there. */
export function InstallHint() {
  const prompt = usePwaStore((s) => s.installPrompt);
  if (isInstalled() || (!prompt && !isIos())) return null;
  return (
    <Card>
      {prompt ? (
        <Button
          onClick={() => {
            // A prompt can be shown once.
            usePwaStore.setState({ installPrompt: null });
            void prompt.prompt();
          }}
        >
          Install app
        </Button>
      ) : (
        <p className="text-body">
          Install on your iPhone or iPad: tap Share, then Add to Home Screen.
        </p>
      )}
    </Card>
  );
}
