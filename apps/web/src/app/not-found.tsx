import type { Metadata } from "next";

import { NotFoundScreen } from "@/components/layout/NotFoundScreen";

export const metadata: Metadata = {
  title: "Ressource introuvable | Attendancy",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return <NotFoundScreen fullScreen />;
}
