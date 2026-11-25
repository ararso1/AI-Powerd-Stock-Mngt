"use client";

import { useEffect } from "react";

/** Registers the network-only worker required for an installable Android wrapper. */
export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* Install still works in a normal browser tab if registration fails. */
    });
  }, []);

  return null;
}
