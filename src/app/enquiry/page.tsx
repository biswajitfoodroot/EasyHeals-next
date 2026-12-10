import type { Metadata } from "next";

import { buildMetadata } from "@/lib/seo";
import { EnquiryForm } from "./EnquiryForm";

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: "Send an Enquiry — Free Help Finding a Hospital or Doctor",
    description: "Tell EasyHeals what treatment, doctor or hospital you need in India. Our team calls you back. Free for patients.",
    path: "/enquiry",
  });
}

export default function EnquiryPage() {
  return <EnquiryForm />;
}
