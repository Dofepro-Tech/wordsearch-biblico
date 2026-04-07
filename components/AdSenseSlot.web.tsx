import React, { useEffect, useRef } from "react";

import "./AdSenseSlot.web.css";

type AdSenseSlotProps = {
  slot: string;
};

declare global {
  interface Window {
    adsbygoogle?: Record<string, unknown>[];
  }
}

const ADSENSE_ID = process.env.EXPO_PUBLIC_ADSENSE_ID?.trim() || "";

export default function AdSenseSlot({ slot }: AdSenseSlotProps) {
  const pushedRef = useRef(false);

  useEffect(() => {
    if (pushedRef.current) return;
    if (!ADSENSE_ID || !slot) return;

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      // Evitamos romper la pantalla si AdSense no esta listo todavia.
    }
  }, [slot]);

  if (!ADSENSE_ID || !slot) {
    return null;
  }

  return (
    <ins
      className="adsbygoogle"
      data-ad-layout="in-article"
      data-ad-client={ADSENSE_ID}
      data-ad-slot={slot}
      data-ad-format="auto"
      data-full-width-responsive="true"
    />
  );
}
