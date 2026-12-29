/* oxlint-disable t3code/no-untranslated-copy -- fork-only: catalog edits would conflict with every upstream sync */
import { SettingsRow } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { useRestartAppTour } from "./appTourState";

export function AppTourSettingsRow() {
  const restartAppTour = useRestartAppTour();
  return (
    <SettingsRow
      title="App tour"
      description="A one-minute look at what everything in the app is."
      control={
        <Button size="sm" variant="outline" onClick={() => void restartAppTour()}>
          Start
        </Button>
      }
    />
  );
}
