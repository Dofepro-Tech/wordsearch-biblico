const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const distApkPath = path.join(
  __dirname,
  "..",
  "dist",
  "downloads",
  "palabravida.apk",
);

const child = spawn("npx expo export --platform web --clear", {
  stdio: "inherit",
  shell: true,
  env: {
    ...process.env,
    EXPO_PUBLIC_AUTH_API_URL: "",
    EXPO_PUBLIC_GAME_API_URL: "",
  },
});

child.on("exit", (code) => {
  if ((code ?? 1) === 0 && fs.existsSync(distApkPath)) {
    fs.rmSync(distApkPath, { force: true });
  }

  process.exit(code ?? 1);
});
