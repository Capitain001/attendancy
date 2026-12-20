import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { requireAuth } from "@attendancy/auth";
import { MobileNavMenu } from "@attendancy/ui";

type NavItem = {
  heading: string;
  to: "/home" | "/planning" | "/classes" | "/sessions" | "/notifications";
};

const navItems: NavItem[] = [
  { heading: "Accueil", to: "/home" },
  { heading: "Planning", to: "/planning" },
  { heading: "Classes", to: "/classes" },
  { heading: "Séances", to: "/sessions" },
  { heading: "Notifications", to: "/notifications" },
];

export const Route = createFileRoute("/_app")({
  beforeLoad: requireAuth,
  component: AppLayout,
});

function AppLayout() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col">
        <Outlet />
      </div>
      <MobileNavMenu
        navItems={navItems}
        renderLink={({ to, onNavigate, className, children }) => (
          <Link
            to={to}
            onClick={onNavigate}
            className={className}
          >
            {children}
          </Link>
        )}
      />
    </div>
  );
}
