import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

/** The tour is open for as long as this device has not seen it to the end or skipped it. */
export const useAppTourSeen = () => useLocalStorage("t3code.tourSeen", false, Schema.Boolean);

export function useRestartAppTour() {
  const [, setSeen] = useAppTourSeen();
  const navigate = useNavigate();
  return async () => {
    setSeen(false);
    await navigate({ to: "/" });
  };
}
