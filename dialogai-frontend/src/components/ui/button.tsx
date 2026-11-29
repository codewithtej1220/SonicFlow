import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-signal focus-visible:outline-offset-2",
  {
    variants: {
      variant: {
        default: "sf-button-primary",
        secondary: "bg-ink-raised text-paper border border-ink-line hover:border-slate-dim",
        ghost: "text-paper hover:bg-ink-raised",
        outline: "border border-ink-line text-paper hover:bg-ink-raised",
        destructive: "sf-button-destructive",
      },
      size: {
        default: "min-h-11 px-5 py-2",
        sm: "min-h-9 px-3 text-xs",
        lg: "min-h-13 px-8 text-base",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
