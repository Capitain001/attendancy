//apps\chat\src\routes\index.tsx
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: ({ context }) => {
    throw redirect({
      to: context.auth.isAuthenticated ? "/channels" : "/auth/login",
    });
  },
});
