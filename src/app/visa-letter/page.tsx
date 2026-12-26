import type { Metadata } from "next";

import { VisaLetterForm } from "@/components/VisaLetterForm";
import { buildMetadata } from "@/lib/seo";

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: "Free Visa Invitation Letter for Medical Treatment in India",
    description: "Patients from abroad can request a free medical visa invitation letter for an Indian hospital. Send your passport details and reports online; no sign-in needed. In most cases ready within 48 hours.",
    path: "/visa-letter",
    keywords: ["medical visa invitation letter India", "visa letter for treatment in India", "free medical visa letter"],
  });
}

export default function VisaLetterPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-4 pb-24 pt-8">
      <VisaLetterForm />
    </main>
  );
}
