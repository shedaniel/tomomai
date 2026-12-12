"use client";

import { useEffect } from "react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { ArrowRight, ArrowUpRight, Database, Headphones, Images, UserRound } from "lucide-react";
import { Button } from "@tomomai/ui";
import { Header } from "@/components/header";
import { GUESSER_URL, HEARDLE_URL } from "@/components/games/maimai/minigame-cards";
import { useAuthDialog } from "@/components/auth/auth-dialog-provider";
import { useGame } from "@/components/providers/game-provider";
import { Link } from "@/i18n/navigation";
import { getTransition } from "@/lib/animation-constants";
import { isGameCnExclusive, supportsGameFeature } from "@/lib/games/frontend";
import type { SignupRequirements } from "@/lib/signup";
import { trpc } from "@/lib/trpc-client";

interface LandingPageProps {
  signInOptions: {
    signup: SignupRequirements;
    passkey: boolean;
    twitterOauth: boolean;
  };
}

function JacketWall({ right = false }: { right?: boolean }) {
  const columns = right ? [[9, 10], [11, 12, 13], [14, 15, 16, 17]] : [[0, 1, 2, 3], [4, 5, 6], [7, 8]];

  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 0.8, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={getTransition({ duration: 0.32, ease: "easeOut" })}
      className={`flex shrink-0 items-center justify-center gap-2 -rotate-4 md:gap-3 ${right ? "max-md:translate-x-6" : "max-md:-translate-x-6"}`}
    >
      {columns.map(column => (
        <div key={column[0]} className="flex gap-2 md:flex-col md:gap-3">
          {column.map(index => (
            <div
              key={index}
              className="size-[clamp(64px,16vw,94px)] rounded-[12%] shadow-sm ring-1 ring-foreground/10 ring-inset md:size-[clamp(88px,9.5vw,134px)]"
              style={{
                backgroundImage: "url(/brand/maimai/collection.webp)",
                backgroundSize: "600% 300%",
                backgroundPosition: `${(index % 6) * 20}% ${Math.floor(index / 6) * 50}%`,
              }}
            />
          ))}
        </div>
      ))}
    </motion.div>
  );
}

function ExploreLink({ href, icon, title, description }: { href: string; icon: React.ReactNode; title: string; description: string }) {
  return (
    <Link
      href={href}
      {...(href.startsWith("https://") && { target: "_blank", rel: "noopener noreferrer" })}
      className="group flex min-w-0 items-start gap-3 border-t border-border py-5 hover:border-primary"
    >
      <span className="mt-0.5 text-primary">{icon}</span>
      <div className="flex-1">
        <p className="font-semibold leading-tight tracking-tight group-hover:text-primary">{title}</p>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">{description}</p>
      </div>
      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
    </Link>
  );
}

export function LandingPage({ signInOptions }: LandingPageProps) {
  const t = useTranslations();
  const utils = trpc.useUtils();
  const { openAuthDialog } = useAuthDialog();
  const game = useGame();
  const { brand } = game;
  const cnMode = isGameCnExclusive(game);

  useEffect(() => {
    utils.user.getSignInOptions.setData(undefined, signInOptions);
  }, [utils, signInOptions]);

  // Signed-out visits to settings land here with `?signin=<path>`. Only same-site settings paths are
  // honoured, so the parameter cannot be used as an open redirect.
  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get("signin");
    if (!next || !next.startsWith("/settings") || next.startsWith("//")) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    openAuthDialog({ callbackURL: next });
  }, [openAuthDialog]);

  const [before, after] = t("landing.headline", { game: brand.displayName }).split(brand.displayName);
  const showJackets = game.id === "maimai";

  return (
    <div className="overflow-x-clip pt-8 pb-12">
      <div className="mx-auto max-w-[1200px] px-4">
        <Header currentTab="dashboard" showDiscordBanner={false} />
      </div>

      <section className="flex flex-col items-center justify-center gap-10 py-5 md:flex-row md:gap-[4vw] md:py-10">
        {showJackets && <JacketWall />}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={getTransition({ duration: 0.5, ease: [0.4, 0, 0.2, 1] })}
          className="w-full shrink-0 px-4 text-center md:w-[min(48vw,680px)] md:py-16"
        >
          <h1 className="text-[clamp(2.5rem,5vw,4.5rem)] leading-[1.03] font-bold tracking-[-0.06em] text-balance">
            {before}<span className="whitespace-nowrap text-primary">{brand.displayName}</span>{after}
          </h1>
          <p className="mx-auto mt-5 max-w-md text-balance text-muted-foreground lg:text-lg">
            {cnMode ? "从舞萌 DX 导入成绩，查看你的 Rating、最佳成绩与历史记录。" : t("landing.subheadline", { net: brand.netName })}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" className="h-12 rounded-full px-6" onClick={() => openAuthDialog()}>
              {t("auth.signIn")} <ArrowRight />
            </Button>
            <Button size="lg" variant="outline" className="h-12 rounded-full px-6" onClick={() => openAuthDialog({ mode: "signup" })}>
              {t("auth.createAccount")}
            </Button>
          </div>
        </motion.div>
        {showJackets && <JacketWall right />}
      </section>

      <nav className="mx-auto mt-10 grid max-w-[1200px] gap-x-6 px-4 sm:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
        <ExploreLink
          href="/db"
          icon={<Database className="size-5" />}
          title={t("landing.links.db.title", { brand: brand.productName })}
          description={t("landing.links.db.description")}
        />
        {brand.exampleProfile && (
          <ExploreLink
            href={`/profile/${encodeURIComponent(brand.exampleProfile.username)}/${brand.exampleProfile.region}`}
            icon={<UserRound className="size-5" />}
            title={t("landing.links.profile.title")}
            description={t("landing.links.profile.description")}
          />
        )}
        {supportsGameFeature(game, "minigames") && (
          <>
            <ExploreLink href={GUESSER_URL} icon={<Images className="size-5" />} title={t("minigames.guesser.title")} description={t("minigames.guesser.tagline")} />
            <ExploreLink href={HEARDLE_URL} icon={<Headphones className="size-5" />} title={t("minigames.heardle.title")} description={t("minigames.heardle.tagline")} />
          </>
        )}
      </nav>
    </div>
  );
}
