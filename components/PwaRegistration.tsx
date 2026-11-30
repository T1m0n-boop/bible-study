"use client";

import { useEffect } from "react";

/**
 * Registers a conservative PWA service worker on HTTPS production deployments.
 * It does not cache HTML, APIs, authentication, user data, or session responses.
 */
export default function PwaRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch((error: unknown) => {
          console.warn("Bible Study offline worker registration failed:", error);
        });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);

  return null;
}
