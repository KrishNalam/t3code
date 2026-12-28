if (!process.env.VITE_DEV_SERVER_URL) {
  process.env.T3CODE_FORK_BUILD = "1";
  // Never the official app's ~/.t3, even when started from one of its terminals: this build can
  // be newer and would upgrade that database.
  process.env.T3CODE_HOME =
    process.env.DREAM_CODE_HOME ||
    require("node:path").join(require("node:os").homedir(), ".dream-code");
}
require("./compileCache.cjs");
require("./main.cjs");
