import type { ReactNode } from "react";

export function SettingsHeader({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <header className="mb-7">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {description && <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>}
    </header>
  );
}
