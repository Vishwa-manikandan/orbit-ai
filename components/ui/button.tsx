import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-ink text-ink-contrast hover:bg-ink-hover",
        secondary: "bg-panel-3 text-text hover:bg-line",
        outline: "bg-panel text-text shadow-soft hover:bg-panel-2",
        ghost: "text-muted hover:bg-hover hover:text-text",
        danger: "bg-late-bg text-rose hover:brightness-95",
      },
      size: {
        sm: "h-8 px-3.5 text-[13px]",
        md: "h-10 px-4.5 text-sm",
        lg: "h-12 px-6 text-[15px]",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}
