import { Agent, fetch as undiciFetch } from "undici";

const AGENT = new Agent({
  connect: {
    rejectUnauthorized: false
  }
});

export function isMaimaidxJpHost(input: string | URL): boolean {
  try {
    const { hostname } = input instanceof URL ? input : new URL(input);
    return hostname === "maimaidx.jp" || hostname.endsWith(".maimaidx.jp");
  } catch {
    return false;
  }
}

// A single keep-alive connection, so every request lands on the same upstream backend.
export function createPinnedAgent({ verifyTls = true }: { verifyTls?: boolean } = {}): Agent {
  return new Agent({
    connections: 1,
    keepAliveTimeout: 60_000,
    keepAliveMaxTimeout: 60_000,
    connect: {
      rejectUnauthorized: verifyTls
    }
  });
}

export function agentFetch(input: string | URL, init?: RequestInit, dispatcher: Agent = AGENT): Promise<Response> {
  return undiciFetch(input as never, { ...init, dispatcher } as never) as unknown as Promise<Response>;
}
