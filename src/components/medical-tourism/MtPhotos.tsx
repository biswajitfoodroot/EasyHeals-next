"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";

import type { MtContent } from "@/lib/medical-tourism/content";
import type { MtLanguageCode } from "@/lib/medical-tourism/languages";
import { heroPhotos, type MtPhoto } from "@/lib/medical-tourism/photos";

import { useMt } from "./MtProvider";

const INTERVAL_MS = 6000;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(REDUCED_MOTION);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}

/**
 * Cross-fades through the pictures. Give it a `key` built from the picture list so
 * a new selection starts at its first picture. Fills its positioned parent.
 */
export function PhotoRotator({
  photos,
  text,
  sizes,
  priority,
}: {
  photos: MtPhoto[];
  text: MtContent["photos"];
  sizes: string;
  priority?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useReducedMotion();
  const count = photos.length;
  const rotating = count > 1 && !paused && !reducedMotion;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((current) => (current + 1) % count);
    }, INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [rotating, count]);

  // Only the neighbours are loaded, so visitors do not download every picture at once.
  const nearby = new Set([index, (index + 1) % count, (index + count - 1) % count]);

  return (
    <>
      {photos.map((item, position) =>
        nearby.has(position) ? (
          <Image
            key={item.id}
            className={position === index ? "mt-photo is-active" : "mt-photo"}
            src={item.src}
            alt={position === index ? text.alt[item.id] : ""}
            aria-hidden={position !== index}
            fill
            sizes={sizes}
            priority={priority && position === 0}
            style={{ objectPosition: item.position }}
          />
        ) : null,
      )}
      {count > 1 && !reducedMotion && (
        <button className="photo-toggle" type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? text.play : text.pause}>
          <span aria-hidden="true">{paused ? "▶" : "❚❚"}</span>
        </button>
      )}
    </>
  );
}

export function HeroPhoto({ text, caption, language }: { text: MtContent["photos"]; caption: string; language: MtLanguageCode }) {
  const { draft } = useMt();
  const photos = heroPhotos(draft.country, language);

  return (
    <figure className="hero-photo">
      <PhotoRotator
        key={photos.map((item) => item.id).join()}
        photos={photos}
        text={text}
        sizes="(max-width: 600px) 100vw, 50vw"
        priority
      />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
