"use client";

import { trackWhatsAppClick } from "@/components/GoogleTag";

import { useMt } from "./MtProvider";

/**
 * Opens a WhatsApp chat with the EasyHeals team straight away. The message carries the page and campaign tag
 * (never health details). With no number connected it falls back to the contact popup.
 */
export function useOpenWhatsApp(whatsappNumber: string, message: string) {
  const { attribution, openDialog } = useMt();
  return () => {
    if (!whatsappNumber) {
      openDialog({ type: "contact", channel: "whatsapp" });
      return;
    }
    const { landingPath, utmCampaign } = attribution();
    const tag = [landingPath, utmCampaign].filter(Boolean).join(" · ");
    trackWhatsAppClick();
    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(tag ? `${message} [${tag}]` : message)}`, "_blank", "noopener,noreferrer");
  };
}
