import { createRoot } from "react-dom/client";
import { AppRouter } from "@attendancy/app";
import { setUserApp } from "@attendancy/auth";
import { router } from "./router";
import "./index.css";

// Déclarée avant toute connexion : jointe à l'enregistrement de l'appareil
setUserApp("TEACHER");

createRoot(document.getElementById("root")!).render(
  <AppRouter router={router} />,
);

