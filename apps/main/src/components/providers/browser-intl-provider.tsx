"use client";

import { NextIntlClientProvider } from "next-intl";
import { useSyncExternalStore, type ComponentProps } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("focus", onChange);
  return () => window.removeEventListener("focus", onChange);
}

function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function BrowserIntlProvider({ timeZone, ...props }: ComponentProps<typeof NextIntlClientProvider>) {
  // Hydrate with the server's zone before switching to the viewer's clock.
  const localZone = useSyncExternalStore(subscribe, browserTimeZone, () => timeZone);
  return <NextIntlClientProvider {...props} timeZone={localZone} />;
}
