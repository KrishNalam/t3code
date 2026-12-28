/**
 * What keeps the fork's packaged app apart from an official T3 Code on the same computer. The
 * boot file turns it on, so development and upstream's tests keep upstream's names.
 */
export const FORK_NAME = "Dream Code";
export const FORK_APP_ID = "app.dreamcode.Desktop";

export const isForkBuild = () => process.env.T3CODE_FORK_BUILD === "1";
