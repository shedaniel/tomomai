import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    $fetch: (...args: unknown[]) => fetchMock(...args),
  },
}));

function bytes(str: string): ArrayBuffer {
  return new TextEncoder().encode(str).buffer;
}

describe("passkey-immediate", () => {
  const originalPublicKeyCredential = globalThis.PublicKeyCredential;
  const originalNavigator = globalThis.navigator;
  const originalWindow = globalThis.window;

  let credentialsGetMock: ReturnType<typeof vi.fn>;
  let getClientCapabilitiesMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    credentialsGetMock = vi.fn();
    getClientCapabilitiesMock = vi.fn().mockResolvedValue({ immediateGet: true });

    Object.defineProperty(globalThis, "window", {
      value: globalThis,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PublicKeyCredential", {
      value: { getClientCapabilities: getClientCapabilitiesMock },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "navigator", {
      value: {
        credentials: { get: credentialsGetMock },
        userActivation: { isActive: true },
      },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "PublicKeyCredential", {
      value: originalPublicKeyCredential,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "window", {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it("stays silent when immediateGet capability is unsupported", async () => {
    getClientCapabilitiesMock.mockResolvedValue({ immediateGet: false });
    const mod = await import("./passkey-immediate");

    const result = await mod.tryImmediatePasskeySignIn({
      isPasskeyEnabled: async () => true,
    });

    expect(result).toEqual({ status: "silent" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(credentialsGetMock).not.toHaveBeenCalled();
  });

  it("stays silent when user activation is inactive", async () => {
    Object.defineProperty(globalThis, "navigator", {
      value: {
        credentials: { get: credentialsGetMock },
        userActivation: { isActive: false },
      },
      configurable: true,
      writable: true,
    });
    const mod = await import("./passkey-immediate");

    const result = await mod.tryImmediatePasskeySignIn({
      isPasskeyEnabled: async () => true,
    });

    expect(result).toEqual({ status: "silent" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(credentialsGetMock).not.toHaveBeenCalled();
  });

  it("stays silent when passkey feature flag is disabled", async () => {
    fetchMock.mockResolvedValue({
      data: { challenge: "AQID", rpId: "tomomai.lol" },
    });
    const mod = await import("./passkey-immediate");

    const result = await mod.tryImmediatePasskeySignIn({
      isPasskeyEnabled: async () => false,
    });

    expect(result).toEqual({ status: "silent" });
    expect(credentialsGetMock).not.toHaveBeenCalled();
  });

  it("uses uiMode immediate without allowCredentials and stays silent on NotAllowedError", async () => {
    fetchMock.mockResolvedValueOnce({
      data: {
        challenge: "AQID",
        rpId: "tomomai.lol",
        timeout: 60000,
        userVerification: "preferred",
      },
    });
    const err = new Error("No local passkeys");
    err.name = "NotAllowedError";
    credentialsGetMock.mockRejectedValueOnce(err);

    const mod = await import("./passkey-immediate");
    const result = await mod.tryImmediatePasskeySignIn({
      isPasskeyEnabled: async () => true,
    });

    expect(result).toEqual({ status: "silent" });
    expect(credentialsGetMock).toHaveBeenCalledTimes(1);
    const [req] = credentialsGetMock.mock.calls[0]!;
    expect(req.uiMode).toBe("immediate");
    expect(req.signal).toBeInstanceOf(AbortSignal);
    expect(req.publicKey.rpId).toBe("tomomai.lol");
    expect(req.publicKey.allowCredentials).toBeUndefined();
    expect(Array.from(new Uint8Array(req.publicKey.challenge))).toEqual([1, 2, 3]);
  });

  it("verifies assertion and returns authenticated on success", async () => {
    fetchMock
      .mockResolvedValueOnce({
        data: { challenge: "AQID", rpId: "tomomai.lol" },
      })
      .mockResolvedValueOnce({
        data: { session: { id: "s1" }, user: { id: "u1" } },
      });

    credentialsGetMock.mockResolvedValueOnce({
      id: "cred-1",
      rawId: bytes("raw"),
      type: "public-key",
      authenticatorAttachment: "platform",
      response: {
        authenticatorData: bytes("auth"),
        clientDataJSON: bytes("client"),
        signature: bytes("sig"),
        userHandle: bytes("user"),
      },
    });

    const onVerifying = vi.fn();
    const mod = await import("./passkey-immediate");
    const result = await mod.tryImmediatePasskeySignIn({
      isPasskeyEnabled: async () => true,
      onVerifying,
    });

    expect(result).toEqual({ status: "authenticated" });
    expect(onVerifying).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/passkey/verify-authentication",
      expect.objectContaining({
        method: "POST",
        throw: false,
        body: {
          response: {
            id: "cred-1",
            rawId: "cmF3",
            response: {
              authenticatorData: "YXV0aA",
              clientDataJSON: "Y2xpZW50",
              signature: "c2ln",
              userHandle: "dXNlcg",
            },
            type: "public-key",
            authenticatorAttachment: "platform",
          },
        },
      }),
    );
  });

  it("returns error when server verification fails", async () => {
    fetchMock
      .mockResolvedValueOnce({
        data: { challenge: "AQID", rpId: "tomomai.lol" },
      })
      .mockResolvedValueOnce({
        error: { message: "Passkey not found" },
      });

    credentialsGetMock.mockResolvedValueOnce({
      id: "cred-1",
      rawId: bytes("raw"),
      type: "public-key",
      authenticatorAttachment: "platform",
      response: {
        authenticatorData: bytes("auth"),
        clientDataJSON: bytes("client"),
        signature: bytes("sig"),
        userHandle: null,
      },
    });

    const mod = await import("./passkey-immediate");
    const result = await mod.tryImmediatePasskeySignIn({
      isPasskeyEnabled: async () => true,
    });

    expect(result).toEqual({ status: "error", message: "Passkey not found" });
  });

  it("aborts in-flight immediate request cleanly", async () => {
    let capturedSignal: AbortSignal | undefined;
    fetchMock.mockResolvedValueOnce({
      data: { challenge: "AQID", rpId: "tomomai.lol" },
    });
    credentialsGetMock.mockImplementationOnce(
      (req: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          capturedSignal = req.signal;
          req.signal?.addEventListener("abort", () => {
            const abortErr = new Error("Aborted");
            abortErr.name = "AbortError";
            reject(abortErr);
          });
        }),
    );

    const mod = await import("./passkey-immediate");
    const promise = mod.tryImmediatePasskeySignIn({
      isPasskeyEnabled: async () => true,
    });

    await vi.waitFor(() => expect(capturedSignal).toBeDefined());
    mod.abortImmediatePasskey();

    expect(capturedSignal?.aborted).toBe(true);
    expect(await promise).toEqual({ status: "silent" });
  });
});
