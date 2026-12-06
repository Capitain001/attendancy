import { createRootRouteWithContext } from "@tanstack/react-router";
import { RootLayout, type RouterContext } from "@attendancy/app";

export const Route = createRootRouteWithContext<RouterContext>()({
  component: ChatRootLayout,
});

// Pas d'en-tête partagé : le chat a son propre shell (voir components/shell). `.chat-frame`
// fixe la hauteur à celle de l'écran visible et applique la zone sûre (index.css).
function ChatRootLayout() {
  return (
    <div className="chat-frame flex flex-col bg-background text-foreground">
      <div className="flex min-h-0 flex-1 flex-col">
        <RootLayout chrome="none" />
      </div>
    </div>
  );
}
