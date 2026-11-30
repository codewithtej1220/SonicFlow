import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 font-data text-xs font-medium tracking-wide uppercase",
  {
    variants: {
      variant: {
        default: "border-ink-line bg-ink text-slate",
        signal: "border-signal/30 bg-signal/10 text-signal",
        pulse: "border-pulse/30 bg-pulse/10 text-pulse",
        flag: "border-flag/30 bg-flag/10 text-flag",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
