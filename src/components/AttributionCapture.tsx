"use client";

import { useEffect } from "react";

import { captureAttribution } from "@/lib/attribution";

/** Remembers which ad, search or link brought the visitor, for 30 days in this browser. Renders nothing. */
export function AttributionCapture() {
  useEffect(() => {
    captureAttribution();
  }, []);
  return null;
}
