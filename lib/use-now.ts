"use client";

import { useEffect, useState } from "react";

const MINUTE = 60_000;
const rounded = () => Math.floor(Date.now() / MINUTE) * MINUTE;

/** The current minute. Rounded so that queries using it can be cached. */
export function useNow(): number {
  const [now, setNow] = useState(rounded);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(rounded()), 5_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
