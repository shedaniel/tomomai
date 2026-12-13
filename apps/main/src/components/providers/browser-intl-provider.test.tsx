// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { useFormatter } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import { BrowserIntlProvider } from "./browser-intl-provider";

function PlayTimes() {
  const format = useFormatter();
  const time = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
  const start = format.dateTime(new Date("2026-11-01T04:23:00Z"), time);
  const end = format.dateTime(new Date("2026-11-01T04:32:00Z"), time);
  const date = format.dateTime(new Date("2026-11-01T16:00:00Z"), { month: "short", day: "numeric" });
  return <span>{start}–{end} · {date}</span>;
}

let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("hydrates UTC markup and shows play times and dates in the browser's time zone", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const view = <BrowserIntlProvider locale="en" messages={{}} timeZone="UTC"><PlayTimes /></BrowserIntlProvider>;
  const container = document.createElement("div");
  container.innerHTML = renderToString(view);
  expect(container.textContent).toBe("04:23–04:32 · Nov 1");

  const options = Intl.DateTimeFormat().resolvedOptions();
  const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...options, timeZone: "Asia/Tokyo" });
  const onRecoverableError = vi.fn();
  await act(async () => { root = hydrateRoot(container, view, { onRecoverableError }); });
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(container.textContent).toBe("13:23–13:32 · Nov 2");

  zone.mockReturnValue({ ...options, timeZone: "America/Los_Angeles" });
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(container.textContent).toBe("21:23–21:32 · Nov 1");
});
