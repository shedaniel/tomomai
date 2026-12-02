"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AuthDialog, type AuthDialogMode } from "@/components/auth/auth-dialog";
import { AuthErrorHandler } from "@/components/auth/auth-error-handler";
import { useGame } from "@/components/providers/game-provider";
import { stripAuthErrorParams } from "@/lib/auth-errors";
import { isGameCnExclusive } from "@/lib/games/frontend";
import { getStrictContext } from "@/lib/get-strict-context";
import {
  abortImmediatePasskey,
  tryImmediatePasskeySignIn,
  warmImmediatePasskeySupport,
} from "@/lib/passkey-immediate";
import { trpc } from "@/lib/trpc-client";

export interface OpenAuthDialogOptions {
  mode?: AuthDialogMode;
  error?: string;
  /** Where to land after signing in. Defaults to the current page. */
  callbackURL?: string;
}

interface AuthDialogContextValue {
  openAuthDialog: (options?: OpenAuthDialogOptions) => void;
}

const [AuthDialogContextProvider, useAuthDialog] = getStrictContext<AuthDialogContextValue>("AuthDialogProvider");

export { useAuthDialog };

function currentPageURL() {
  const params = stripAuthErrorParams(new URLSearchParams(window.location.search));
  const qs = params.toString();
  return `${window.location.pathname}${qs ? `?${qs}` : ""}`;
}

export function AuthDialogProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("auth");
  const cnMode = isGameCnExclusive(useGame());
  const utils = trpc.useUtils();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AuthDialogMode>("signin");
  const [error, setError] = useState<string | null>(null);
  const [callbackURL, setCallbackURL] = useState("/");
  const [passkeyVerifying, setPasskeyVerifying] = useState(false);

  useEffect(() => {
    void warmImmediatePasskeySupport();
    return () => abortImmediatePasskey();
  }, []);

  const openAuthDialog = useCallback(
    (options: OpenAuthDialogOptions = {}) => {
      const nextMode = options.mode ?? "signin";
      const nextError = options.error ?? null;
      const nextCallbackURL = options.callbackURL ?? currentPageURL();

      abortImmediatePasskey();
      setPasskeyVerifying(false);
      setMode(nextMode);
      setError(nextError);
      setCallbackURL(nextCallbackURL);
      setMounted(true);
      setOpen(true);

      if (nextMode === "signin" && !nextError && !cnMode) {
        void tryImmediatePasskeySignIn({
          isPasskeyEnabled: async () => {
            const signInOptions = await utils.user.getSignInOptions.ensureData(undefined, { staleTime: Infinity });
            return signInOptions.passkey;
          },
          onVerifying: () => setPasskeyVerifying(true),
        }).then((result) => {
          if (result.status === "authenticated") {
            window.location.assign(nextCallbackURL);
            return;
          }
          setPasskeyVerifying(false);
          if (result.status === "error") {
            setError(result.message ?? t("passkey.errorGeneric"));
          }
        });
      }
    },
    [cnMode, t, utils],
  );

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    if (!nextOpen) {
      abortImmediatePasskey();
      setPasskeyVerifying(false);
    }
    setOpen(nextOpen);
  }, []);

  const handleModeChange = useCallback((nextMode: AuthDialogMode) => {
    if (nextMode !== "signin") {
      abortImmediatePasskey();
      setPasskeyVerifying(false);
    }
    setMode(nextMode);
  }, []);

  const value = useMemo(() => ({ openAuthDialog }), [openAuthDialog]);

  return (
    <AuthDialogContextProvider value={value}>
      {children}
      <Suspense fallback={null}>
        <AuthErrorHandler openAuthDialog={openAuthDialog} />
      </Suspense>
      {mounted && (
        <AuthDialog
          open={open}
          onOpenChange={handleOpenChange}
          mode={mode}
          onModeChange={handleModeChange}
          error={error}
          onErrorChange={setError}
          callbackURL={callbackURL}
          passkeyVerifying={passkeyVerifying}
        />
      )}
    </AuthDialogContextProvider>
  );
}
