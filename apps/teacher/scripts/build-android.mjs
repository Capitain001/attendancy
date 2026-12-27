import { readFileSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { configureAndroidFirebase } from "./android-firebase.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sharedAndroidSigner = resolve(appDir, "../../tools/tauri/sign-android-apk.mjs");
const tauriConfig = JSON.parse(
  readFileSync(resolve(appDir, "src-tauri/tauri.conf.json"), "utf8"),
);
const applicationId = tauriConfig.identifier;
if (!applicationId) {
  throw new Error("Champ `identifier` introuvable dans src-tauri/tauri.conf.json.");
}

const USAGE =
  "Usage: bun --cwd apps/teacher build:android [dev|production] [--debug] [-target:<target>] [-api:<url>]";

const args = process.argv.slice(2);
const requestedMode =
  args[0] === "dev" || args[0] === "production" ? args.shift() : undefined;
const mode = requestedMode ?? "production";

let target;
let isDebug = false;
let apiUrl;

for (const option of args) {
  if (option === "--debug") {
    if (isDebug) throw new Error("L'option --debug est dupliquée.");
    isDebug = true;
    continue;
  }

  if (option.startsWith("-target:")) {
    if (target !== undefined) {
      throw new Error("L'option -target:<target> ne peut être indiquée qu'une fois.");
    }
    target = option.slice("-target:".length).trim();
    if (!target) throw new Error(`Valeur manquante pour -target:<target>.\n${USAGE}`);
    continue;
  }

  if (option.startsWith("-api:")) {
    if (apiUrl !== undefined) {
      throw new Error("L'option -api:<url> ne peut être indiquée qu'une fois.");
    }
    apiUrl = option.slice("-api:".length).trim();
    continue;
  }

  throw new Error(`Option inconnue : ${option}\n${USAGE}`);
}

if (apiUrl !== undefined) {
  let parsedUrl;
  try {
    parsedUrl = new URL(apiUrl);
  } catch {
    throw new Error(`URL API invalide : ${apiUrl}`);
  }
  if (
    !["http:", "https:"].includes(parsedUrl.protocol) ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error(`URL API invalide : ${apiUrl}`);
  }
  apiUrl = apiUrl.replace(/\/+$/, "");
}

const env = { ...process.env };
if (mode === "dev") {
  env.VITE_API_URL = apiUrl ?? "http://localhost:3000";
} else if (apiUrl !== undefined) {
  env.VITE_API_URL = apiUrl;
}

const targetLabel = target ?? "universal";
console.log(
  `Build Teacher Android (${mode}, target: ${targetLabel}${isDebug ? ", debug" : ", release"}) — API: ${
    env.VITE_API_URL ?? "apps/teacher/.env"
  }`,
);

// gen/ est recréé par `tauri android init` : la configuration Firebase y est recopiée ici
configureAndroidFirebase(appDir);

const tauriArgs = ["run", "tauri", "android", "build", "--apk"];
if (isDebug) tauriArgs.push("--debug");
if (target) tauriArgs.push("--target", target);

const build = spawnSync("bun", tauriArgs, {
  cwd: appDir,
  env,
  stdio: "inherit",
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const devSuffix = mode === "dev" ? "-dev" : "";
const artifactName = isDebug
  ? `Attendancy-Teacher-${targetLabel}${devSuffix}-debug.apk`
  : `Attendancy-Teacher-${targetLabel}${devSuffix}-debug-signed.apk`;
const outputPath = resolve(appDir, "artifacts", artifactName);

await mkdir(dirname(outputPath), { recursive: true });

if (isDebug) {
  const debugApkPath = resolve(
    appDir,
    "src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk",
  );
  await copyFile(debugApkPath, outputPath);
  console.log(`Finalized debug APK at ${outputPath}`);
} else {
  const unsignedApkPath = resolve(
    appDir,
    "src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk",
  );
  const sign = spawnSync(
    process.execPath,
    [
      sharedAndroidSigner,
      "--input",
      unsignedApkPath,
      "--output",
      outputPath,
      "--application-id",
      applicationId,
    ],
    { cwd: appDir, env, stdio: "inherit" },
  );
  if (sign.error) throw sign.error;
  if (sign.status !== 0) process.exit(sign.status ?? 1);
}
