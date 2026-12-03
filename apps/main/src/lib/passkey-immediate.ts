"use client";

import { authClient } from "@/lib/auth-client";

interface ImmediateCredentialRequestOptions extends CredentialRequestOptions {
  uiMode?: "immediate";
}

interface PublicKeyCredentialWithCapabilities {
  getClientCapabilities?: () => Promise<Record<string, boolean | undefined>>;
}

interface GenerateAuthenticateOptionsResponse {
  challenge: string;
  rpId?: string;
  timeout?: number;
  userVerification?: UserVerificationRequirement;
  extensions?: AuthenticationExtensionsClientInputs;
}

export type ImmediatePasskeyResult =
  | { status: "authenticated" }
  | { status: "silent" }
  | { status: "error"; message?: string };

let immediateSupport: boolean | null = null;
let supportCheckPromise: Promise<boolean> | null = null;
let activeController: AbortController | null = null;

function base64URLToBuffer(base64url: string): ArrayBuffer {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function bufferToBase64URL(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function warmImmediatePasskeySupport(): Promise<boolean> {
  if (immediateSupport !== null) return Promise.resolve(immediateSupport);
  if (supportCheckPromise) return supportCheckPromise;

  if (typeof window === "undefined" || typeof PublicKeyCredential === "undefined") {
    immediateSupport = false;
    return Promise.resolve(false);
  }

  const pkc = PublicKeyCredential as unknown as PublicKeyCredentialWithCapabilities;
  if (typeof pkc.getClientCapabilities !== "function") {
    immediateSupport = false;
    return Promise.resolve(false);
  }

  supportCheckPromise = pkc
    .getClientCapabilities()
    .then((caps) => {
      immediateSupport = Boolean(caps?.immediateGet);
      return immediateSupport;
    })
    .catch(() => {
      immediateSupport = false;
      return false;
    });

  return supportCheckPromise;
}

export function abortImmediatePasskey(): void {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
}

export async function tryImmediatePasskeySignIn(opts: {
  isPasskeyEnabled: () => Promise<boolean>;
  onVerifying?: () => void;
}): Promise<ImmediatePasskeyResult> {
  if (typeof navigator === "undefined" || !navigator.credentials?.get) return { status: "silent" };
  if (navigator.userActivation && !navigator.userActivation.isActive) return { status: "silent" };

  const supported = immediateSupport ?? (await warmImmediatePasskeySupport());
  if (!supported) return { status: "silent" };

  abortImmediatePasskey();
  const controller = new AbortController();
  activeController = controller;
  const { signal } = controller;

  try {
    const [enabled, optionsRes] = await Promise.all([
      opts.isPasskeyEnabled().catch(() => false),
      authClient.$fetch<GenerateAuthenticateOptionsResponse>("/passkey/generate-authenticate-options", {
        method: "GET",
        throw: false,
        signal,
      }),
    ]);

    if (signal.aborted || !enabled || !optionsRes.data?.challenge) {
      return { status: "silent" };
    }

    const { challenge, rpId, timeout, userVerification, extensions } = optionsRes.data;
    // Immediate UI mode requires allowCredentials to be omitted.
    const publicKey: PublicKeyCredentialRequestOptions = {
      challenge: base64URLToBuffer(challenge),
      ...(rpId ? { rpId } : {}),
      ...(timeout !== undefined ? { timeout } : {}),
      ...(userVerification ? { userVerification } : {}),
      ...(extensions ? { extensions } : {}),
    };

    const requestOptions: ImmediateCredentialRequestOptions = {
      publicKey,
      uiMode: "immediate",
      signal,
    };

    let credential: Credential | null;
    try {
      credential = await navigator.credentials.get(requestOptions);
    } catch {
      return { status: "silent" };
    }

    if (signal.aborted || !credential || credential.type !== "public-key") {
      return { status: "silent" };
    }

    const pkCredential = credential as PublicKeyCredential;
    const assertion = pkCredential.response as AuthenticatorAssertionResponse;
    const responseBody = {
      id: pkCredential.id,
      rawId: bufferToBase64URL(pkCredential.rawId),
      response: {
        authenticatorData: bufferToBase64URL(assertion.authenticatorData),
        clientDataJSON: bufferToBase64URL(assertion.clientDataJSON),
        signature: bufferToBase64URL(assertion.signature),
        userHandle: assertion.userHandle ? bufferToBase64URL(assertion.userHandle) : undefined,
      },
      type: pkCredential.type,
      authenticatorAttachment: pkCredential.authenticatorAttachment ?? undefined,
    };

    opts.onVerifying?.();

    const verified = await authClient.$fetch<Record<string, unknown>>("/passkey/verify-authentication", {
      method: "POST",
      body: { response: responseBody },
      throw: false,
      signal,
    });

    if (signal.aborted) return { status: "silent" };
    if (verified.error) {
      return { status: "error", message: verified.error.message };
    }
    return { status: "authenticated" };
  } catch {
    return { status: "silent" };
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
  }
}
