import type { ComponentType, ReactNode } from "react";
import { Label } from "@tomomai/ui";
import { cn } from "@/lib/utils";

type IconComponent = ComponentType<{ className?: string }>;

type CommonProps = {
  icon?: IconComponent;
  label: ReactNode;
  description?: ReactNode;
  htmlFor?: string;
  className?: string;
  labelClassName?: string;
};

type StackedProps = CommonProps & {
  layout?: "stacked";
  action?: ReactNode;
  children?: ReactNode;
};

type InlineProps = CommonProps & {
  layout: "inline";
  action: ReactNode;
  children?: ReactNode;
};

export type SettingsFieldProps = StackedProps | InlineProps;

export function SettingsField(props: SettingsFieldProps) {
  const { icon: Icon, label, description, htmlFor, action, children, className, labelClassName } = props;

  const labelEl = (
    <Label htmlFor={htmlFor} className={cn("flex items-center gap-2 font-semibold leading-snug", labelClassName)}>
      {Icon && <Icon className="size-4 shrink-0 text-primary" />}
      {label}
    </Label>
  );

  return (
    <div className={cn("grid min-w-0 gap-2.5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="grid min-w-0 flex-1 basis-40 gap-1">
          {labelEl}
          {description && <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="max-w-full shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}
