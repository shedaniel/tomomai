"use client";

import { DiscordIcon } from "@tomomai/ui";
import { ArrowUpRight, X } from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { getTransition } from "@/lib/animation-constants";

export function DiscordBanner({ inviteUrl, onDismiss }: { inviteUrl: string; onDismiss: () => void }) {
  const t = useTranslations();

  return (
    <motion.div
      className="mb-5 flex items-center gap-2 rounded-xl bg-muted/50 py-1.5 pl-3 pr-1.5 text-xs sm:text-sm"
      initial={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={getTransition({ duration: 0.3, ease: [0.4, 0, 0.2, 1] })}
    >
      <DiscordIcon className="size-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
      <p className="min-w-0 flex-1 leading-relaxed text-muted-foreground">
        {t("publicHeader.discordBanner")}{" "}
        <a
          href={inviteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-semibold text-foreground hover:underline"
        >
          {t("common.discord")}<ArrowUpRight className="size-3.5" />
        </a>
      </p>
      <button
        type="button"
        onClick={onDismiss}
        className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t("common.close")}
      >
        <X className="size-4" />
      </button>
    </motion.div>
  );
}
