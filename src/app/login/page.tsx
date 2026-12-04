import type { Metadata } from "next";
import { Suspense } from "react";

import { codeChannel } from "@/lib/sign-in/channel";

import LoginClient from "./LoginClient";

// the phone option depends on live settings (WhatsApp channel and switch)
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign In | EasyHeals",
  description: "Sign in to your EasyHeals patient account with WhatsApp or Google.",
};

export default async function LoginPage() {
  // WhatsApp codes only (no SMS); without a channel the page offers Google alone
  const phoneSignIn = (await codeChannel()) !== null;
  return (
    <Suspense>
      <LoginClient phoneSignIn={phoneSignIn} />
    </Suspense>
  );
}
