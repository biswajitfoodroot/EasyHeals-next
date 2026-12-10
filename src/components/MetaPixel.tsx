"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * The Meta (Facebook) pixel, for measuring EasyHeals' ads.
 *
 * Health site, so it is kept narrow: it loads only on the pages ads point to (home, medical tourism,
 * enquiry), never on pages whose address names a condition, hospital or doctor. Automatic collection of
 * button clicks and page details is off, and only "PageView" and "Lead" are sent: no name, phone or
 * health detail. "Automatic advanced matching" must also stay off in Meta Events Manager.
 */
export const META_PIXEL_ID = "737104720717482";

export const pixelAllowedOn = (pathname: string | null) =>
  !!pathname && (pathname === "/" || ["/medicaltourism", "/enquiry"].some((area) => pathname === area || pathname.startsWith(`${area}/`)));

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue: unknown[]; push: unknown; loaded: boolean; version: string; disablePushState: boolean };
type PixelWindow = { fbq?: Fbq; _fbq?: Fbq };

/** Meta's standard loader, written out so its automatic tracking can be switched off before it starts. */
function loadPixel(): Fbq {
  const w = window as unknown as PixelWindow;
  if (w.fbq) return w.fbq;
  const fbq = ((...args: unknown[]) => {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  }) as Fbq;
  Object.assign(fbq, { queue: [], push: fbq, loaded: true, version: "2.0", disablePushState: true });
  w.fbq = w._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  fbq("set", "autoConfig", false, META_PIXEL_ID);
  fbq("init", META_PIXEL_ID);
  return fbq;
}

/** Counts one lead in Meta. Does nothing where the pixel is not loaded. */
export function trackMetaLead(): void {
  (window as unknown as PixelWindow).fbq?.("track", "Lead");
}

export function MetaPixel() {
  const pathname = usePathname();
  useEffect(() => {
    if (pixelAllowedOn(pathname)) loadPixel()("track", "PageView");
  }, [pathname]);
  return null;
}
