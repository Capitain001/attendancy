import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "../../components/account/AccountPage";
import { ScreenFrame } from "../../components/shell";

export const Route = createFileRoute("/_app/account")({
  component: AccountRoute,
});

function AccountRoute() {
  return (
    <ScreenFrame title="Compte">
      <AccountPage />
    </ScreenFrame>
  );
}
