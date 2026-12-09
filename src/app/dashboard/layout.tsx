// Auth is handled by middleware.ts — redirects to /login?next={path} if no session.
// P5: SessionHealthProvider adds sliding window re-auth modal (no redirect on expiry).
import { SessionHealthProvider } from "@/components/SessionHealthProvider";
import { codeChannel } from "@/lib/sign-in/channel";

// the phone option depends on live settings (same switch as the login page)
export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const phoneSignIn = (await codeChannel().catch(() => null)) !== null;
  return <SessionHealthProvider phoneSignIn={phoneSignIn}>{children}</SessionHealthProvider>;
}
