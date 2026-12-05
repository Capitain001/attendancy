Keystore & configuration
Keystore créé : D:\KEYS\attendancy-chat-upload.jks (RSA 2048, alias upload, validité 10 000 jours, CN=Attendancy Chat, O=Attendancy, mot de passe aléatoire de 24 caractères).
keystore.properties créé (ignoré par Git).
Empreinte SHA-256 du certificat : ced1abe695b9b7673896a5947778215dccdb40f1e5de97833afb41d98678b1d4
Artefacts release signés (aarch64
armv7, versionCode=1, R8 actif)
APK signé (~25 Mo) : app-universal-release.apk
apksigner verify --print-certs : signé par CN=Attendancy Chat, O=Attendancy — OK.
zipalign -c -P 16 -v 4 : Verification successful.
ELF arm64-v8a : LOAD en align 2**14 et GNU_RELRO aligné sur 0x8c0000 (16 Ko) — OK.
AAB signé (~12 Mo) : app-universal-release.aab
jarsigner -verify : jar verified. (avertissement normal sur certificat auto-signé).

//apps\chat\src\routes\lan.tsx
import { createFileRoute } from '@tanstack/react-router'
import { LanPage } from '../lan/LanPage'

// Hors du layout `_app` : aucune garde d'auth, aucun fournisseur du chat en ligne
export const Route = createFileRoute('/lan')({
  component: LanPage,
})


//Cargo.toml
[workspace]
members = ["apps/*/src-tauri", "crates/chat/relay"]
resolver = "2"

[workspace.package]
version = "0.1.0"
edition = "2021"

[workspace.dependencies]
serde = { version = "1", features = ["derive"] }
serde_json = "1"
tauri = "2"
tauri-build = "2"
tauri-plugin-opener = "2"


//apps\chat\src-tauri\Cargo.toml

[package]
name = "attendancy-chat"
version.workspace = true
description = "Attendancy Chat app"
authors = []
edition.workspace = true

[lib]
name = "attendancy_chat_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { workspace = true }

[dependencies]
tauri = { workspace = true }
# WebSocket natif : le client LAN des appareils (ws:// vers l'hôte), sans passer par le navigateur
tauri-plugin-websocket = "2"
# Le relais et le service d'hébergement (HostService, pick_addresses)
chat-relay = { path = "../../../crates/chat/relay" }
# Liste des interfaces réseau ; `link-local` : sans elle, les 169.254.x.x sont filtrées et le
# repli de pick_addresses (réseau sans DHCP) ne servirait jamais
if-addrs = { version = "0.13", features = ["link-local"] }
serde = { version = "1", features = ["derive"] }
# Seulement `broadcast::error::RecvError`, pour distinguer « en retard » de « fermé »
tokio = { version = "1", features = ["sync"] }

[dev-dependencies]
serde_json = "1"


//apps\chat\package.json
{
  "name": "@attendancy/chat-app",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "bun x tsc --noEmit && vite build",
    "check-types": "bun x tsc --noEmit",
    "tauri": "tauri",
    "tauri:dev": "tauri dev",
    "tauri:icons": "tauri icon ../desktop/src-tauri/icons/128x128@2x.png --output src-tauri/icons",
    "build:desktop": "node scripts/build-desktop.mjs"
  },
  "dependencies": {
    "@attendancy/app": "workspace:*",
    "@attendancy/auth": "workspace:*",
    "@attendancy/cache": "workspace:*",
    "@attendancy/chat": "workspace:*",
    "@attendancy/rpc": "workspace:*",
    "@attendancy/types": "workspace:*",
    "@attendancy/ui": "workspace:*",
    "@attendancy/user": "workspace:*",
    "@tanstack/react-query": "^5.104.1",
    "@tanstack/react-query-persist-client": "^5.104.1",
    "@tanstack/react-router": "^1.170.41",
    "@tauri-apps/api": "^2",
    "@tauri-apps/plugin-websocket": "^2.5.0",
    "date-fns": "^4.4.0",
    "framer-motion": "^13.4.4",
    "idb-keyval": "^6.2.1",
    "lucide-react": "^1.48.0",
    "qrcode": "^1.5.4",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "sonner": "^2.0.8"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.3",
    "@tanstack/router-plugin": "^1.114.0",
    "@tauri-apps/cli": "^2",
    "@types/qrcode": "^1.5.5",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "@vitejs/plugin-react": "^4.3.4",
    "tailwindcss": "^4.3.3",
    "typescript": "^6",
    "vite": "^6.0.0"
  }
}
