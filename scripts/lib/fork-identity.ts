import { FORK_APP_ID, FORK_NAME } from "../../apps/desktop/src/app/forkIdentity.ts";

export const FORK_LINUX_ICON_PNG = "assets/dream/icon-1024.png";

/** Set by the fork's release script, so upstream's packaging and its tests stay as they are. */
export const isForkPackage = () => process.env.DREAM_CODE_BUILD === "1";

/** Packages the Linux app under the fork's own name, so it installs beside an official T3 Code. */
export function applyForkIdentity(buildConfig: Record<string, unknown>): void {
  const linux = buildConfig.linux as Record<string, unknown>;
  buildConfig.appId = FORK_APP_ID;
  buildConfig.productName = FORK_NAME;
  buildConfig.artifactName = "Dream-Code-${version}-${arch}.${ext}";
  // The app looks here for newer builds. Left out, it never updates itself.
  const updateUrl = process.env.DREAM_CODE_UPDATE_URL;
  buildConfig.publish = updateUrl
    ? [{ provider: "generic", url: updateUrl, channel: "latest" }]
    : null;
  delete buildConfig.appImage;
  buildConfig.linux = {
    ...linux,
    target: ["AppImage"],
    executableName: "dream-code",
    synopsis: "Unofficial build based on the T3 Code source code",
    maintainer: "Unofficial build",
    // t3code:// links belong to the official app.
    protocols: [],
    desktop: { entry: { StartupWMClass: FORK_APP_ID } },
  };
}
