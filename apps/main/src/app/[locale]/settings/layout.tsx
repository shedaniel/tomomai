import { getServerSession } from "@/lib/auth-server";
import { SettingsSidebar } from "@/components/settings/sidebar";
import { UnsavedChangesProvider } from "@/components/settings/primitives";
import { Link, redirect } from "@/i18n/navigation"
import { BrandLogo } from "@/components/brand-logo";
import { useFlags } from "@/lib/flags";
import { headers } from "next/headers";
import { SearchButton } from "@/components/command-palette/search-button";

function stripLocale(path: string, locale: string): string {
  return path === `/${locale}` || path.startsWith(`/${locale}/`) || path.startsWith(`/${locale}?`) ? path.slice(locale.length + 1) || "/" : path;
}

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getServerSession();

  if (!session) {
    // Open sign-in on the landing page and come back to the settings page that was asked for.
    const requested = stripLocale((await headers()).get("x-pathname") ?? "", locale);
    const signin = requested.startsWith("/settings") ? requested : "/settings";
    redirect({ href: { pathname: "/", query: { signin } }, locale });
  }

  const flags = await useFlags();

  return (
    <div className="container mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-5 flex items-center justify-between gap-4 border-b pb-5 sm:mb-8">
        <Link href="/">
          <BrandLogo section="dashboard" height={44} priority />
        </Link>
        <SearchButton />
      </div>

      <UnsavedChangesProvider>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8 lg:gap-12">
          <aside className="shrink-0 sm:sticky sm:top-6">
            <SettingsSidebar flags={flags} />
          </aside>

          <main className="flex-1 min-w-0">{children}</main>
        </div>
      </UnsavedChangesProvider>
    </div>
  );
}
