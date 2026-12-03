/**
 * Discord delivery token: binds a render token to the Discord interaction it
 * may be uploaded to, so `/discord/render` accepts no unsigned target fields.
 *
 *   token = base64url(JSON body) || "." || base64url(HMAC-SHA256(subkey, body))
 *
 * The subkey is derived from RENDER_TOKEN_SECRET with a fixed label, so a
 * render token (handed to end users via `/img`) can never verify here and a
 * delivery token can never verify as a render token. The signature covers the
 * exact JSON bytes, and `payloadJson` stays a string that render forwards to
 * Discord verbatim.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

const DELIVERY_KEY_LABEL = "tomomai/render/discord-delivery/v1";

export interface DiscordDelivery {
  /** The v3 render token for the image to render. */
  renderToken: string;
  applicationId: string;
  interactionToken: string;
  /** The Discord message body (content/embeds/components), already JSON-encoded. */
  payloadJson: string;
  filename: string;
}

export type DiscordDeliveryVerifyResult =
  | { ok: true; delivery: DiscordDelivery }
  | { ok: false; reason: "malformed" | "bad-signature" | "invalid-target" };

const APPLICATION_ID_RE = /^\d{17,20}$/;
const INTERACTION_TOKEN_RE = /^[A-Za-z0-9._-]{1,500}$/;
const FILENAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

/** True when every target field is safe to interpolate into the Discord URL and upload. */
export function isValidDiscordTarget(d: Pick<DiscordDelivery, "applicationId" | "interactionToken" | "filename">): boolean {
  return (
    APPLICATION_ID_RE.test(d.applicationId) &&
    INTERACTION_TOKEN_RE.test(d.interactionToken) &&
    FILENAME_RE.test(d.filename)
  );
}

function deliveryKey(secret: string): Buffer {
  return createHmac("sha256", secret).update(DELIVERY_KEY_LABEL).digest();
}

function mac(body: Buffer, secret: string): Buffer {
  return createHmac("sha256", deliveryKey(secret)).update(body).digest();
}

export function mintDiscordDeliveryToken(delivery: DiscordDelivery, secret: string): string {
  if (!isValidDiscordTarget(delivery)) {
    throw new Error("Invalid Discord delivery target");
  }
  const body = Buffer.from(
    JSON.stringify({
      t: delivery.renderToken,
      a: delivery.applicationId,
      i: delivery.interactionToken,
      p: delivery.payloadJson,
      f: delivery.filename,
    }),
    "utf8",
  );
  return `${body.toString("base64url")}.${mac(body, secret).toString("base64url")}`;
}

/** Verify signature + target fields. The inner render token is NOT verified here. */
export function verifyDiscordDeliveryToken(token: string, secret: string): DiscordDeliveryVerifyResult {
  const dot = token.indexOf(".");
  if (dot < 0) return { ok: false, reason: "malformed" };

  const body = Buffer.from(token.slice(0, dot), "base64url");
  const got = Buffer.from(token.slice(dot + 1), "base64url");
  const expected = mac(body, secret);
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
    return { ok: false, reason: "bad-signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body.toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (typeof parsed !== "object" || parsed === null) return { ok: false, reason: "malformed" };
  const { t, a, i, p, f } = parsed as Record<string, unknown>;
  if (
    typeof t !== "string" ||
    typeof a !== "string" ||
    typeof i !== "string" ||
    typeof p !== "string" ||
    typeof f !== "string"
  ) {
    return { ok: false, reason: "malformed" };
  }

  const delivery: DiscordDelivery = {
    renderToken: t,
    applicationId: a,
    interactionToken: i,
    payloadJson: p,
    filename: f,
  };
  if (!isValidDiscordTarget(delivery)) return { ok: false, reason: "invalid-target" };
  return { ok: true, delivery };
}
