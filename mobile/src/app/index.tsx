import { Redirect } from "expo-router";
import { useAuth } from "~/stores/auth-store";

/** "/" → the right place for the current session. */
export default function Index() {
  const status = useAuth((s) => s.status);
  if (status === "signedIn") return <Redirect href="/dashboard" />;
  if (status === "verify") return <Redirect href="/verify-email" />;
  return <Redirect href="/login" />;
}
