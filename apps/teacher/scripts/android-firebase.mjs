// Configure Firebase dans src-tauri/gen/, ignoré par git et recréé par `tauri android init`.
// Rejouable sans doublon. Lancé par build-android.mjs, ou seul avant `tauri android dev`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const CLASSPATH = 'classpath("com.google.gms:google-services:4.4.2")';
const APPLY = 'apply(plugin = "com.google.gms.google-services")';

export function addClasspath(source) {
  if (source.includes("com.google.gms:google-services")) return source;
  const block = /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/;
  if (!block.test(source)) {
    throw new Error("Bloc `buildscript { dependencies {` introuvable dans build.gradle.kts.");
  }
  return source.replace(block, `$1\n        ${CLASSPATH}`);
}

export function applyPlugin(source) {
  if (source.includes("com.google.gms.google-services")) return source;
  return `${source.trimEnd()}\n\n${APPLY}\n`;
}

export function configureAndroidFirebase(appDir) {
  const { identifier } = JSON.parse(
    readFileSync(resolve(appDir, "src-tauri/tauri.conf.json"), "utf8"),
  );
  const source = resolve(appDir, "config/android/google-services.json");
  const android = resolve(appDir, "src-tauri/gen/android");

  if (!existsSync(source)) {
    throw new Error(`google-services.json manquant : ${source}`);
  }
  const services = readFileSync(source, "utf8");
  const known = JSON.parse(services).client?.some(
    (client) => client.client_info?.android_client_info?.package_name === identifier,
  );
  if (!known) {
    throw new Error(`google-services.json ne contient pas l'application ${identifier}.`);
  }
  if (!existsSync(android)) {
    throw new Error("Projet Android absent : lancez d'abord `bun run tauri:android:init`.");
  }

  writeFileSync(resolve(android, "app/google-services.json"), services);
  for (const [file, patch] of [
    ["build.gradle.kts", addClasspath],
    ["app/build.gradle.kts", applyPlugin],
  ]) {
    const path = resolve(android, file);
    writeFileSync(path, patch(readFileSync(path, "utf8")));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  configureAndroidFirebase(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  console.log("Firebase configuré dans src-tauri/gen/android.");
}
