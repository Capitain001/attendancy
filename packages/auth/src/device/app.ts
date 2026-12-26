import type { UserApp } from "./types";

// Application qui utilise ce paquet : déclarée une fois dans son main.tsx
let userApp: UserApp | undefined;

export function setUserApp(app: UserApp) {
  userApp = app;
}

export function getUserApp() {
  return userApp;
}
