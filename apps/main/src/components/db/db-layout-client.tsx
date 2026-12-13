"use client";

import { Header } from "@/components/header";
import type { CatalogSectionId } from "@/lib/games/types";
import { User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useSelectedLayoutSegments } from "next/navigation";
import type { ReactNode } from "react";

function TypeSelector({
  currentType,
  types,
}: {
  currentType: string;
  types: readonly CatalogSectionId[];
}) {
  const t = useTranslations();

  return (
    <nav aria-label={t("header.tabs.db")} className="mb-5 flex gap-5 overflow-x-auto border-b scrollbar-none sm:gap-7">
      {types.map(type => (
        <Link
          key={type}
          href={`/db/${type}`}
          scroll={false}
          prefetch={currentType === type ? false : undefined}
          aria-current={currentType === type ? "page" : undefined}
          className={cn(
            "shrink-0 border-b-2 py-3 text-sm font-semibold hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
            currentType === type ? "border-primary text-primary" : "border-transparent text-muted-foreground"
          )}
        >
          {t(`db.types.${type}`)}
        </Link>
      ))}
    </nav>
  );
}

function BetaBanner() {
  const t = useTranslations("db.beta");

  return (
    <div className="-mt-2 mb-2 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground" data-nosnippet>
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p><strong className="mr-2 font-semibold text-foreground">{t("title")}</strong>{t("description")}</p>
    </div>
  );
}

export function DbLayoutClient({
  user,
  children,
  types,
  customThemesEnabled = false,
}: {
  user: User | null;
  children: ReactNode;
  types: readonly CatalogSectionId[];
  customThemesEnabled?: boolean;
}) {
  const segments = useSelectedLayoutSegments();
  const currentType = (segments[0] as string | undefined) ?? "home";

  return (
    <div className="container mx-auto max-w-[1300px] px-4 pt-8">
      <Header currentTab="db" showDiscordBanner={false} customThemesEnabled={customThemesEnabled}
        user={user ? {
          user,
          menu: null,
        } : undefined}
      />

      <BetaBanner />

      <TypeSelector currentType={currentType} types={types} />

      <div className="min-h-[50vh]">{children}</div>
    </div>
  );
}
