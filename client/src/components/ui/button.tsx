import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * Material 3 button types as pills: filled, filled tonal, outlined and text.
 * Hover is a state layer of the content colour, as in Material.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-colors duration-150 outline-none select-none disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground hover:bg-[color-mix(in_oklab,var(--primary),var(--on-primary)_8%)]",
        tonal:
          "bg-tonal text-tonal-foreground hover:bg-[color-mix(in_oklab,var(--secondary-container),var(--on-secondary-container)_8%)]",
        outline: "border border-line bg-transparent text-foreground hover:bg-foreground/8",
        text: "bg-transparent text-primary hover:bg-primary/8",
        quiet: "bg-transparent text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
        danger: "bg-transparent text-error hover:bg-error/8",
      },
      size: {
        lg: "h-14 px-7 text-base [&_svg]:size-5",
        default: "h-12 px-6 text-base [&_svg]:size-5",
        sm: "h-10 px-4 text-sm [&_svg]:size-4",
        icon: "size-12 [&_svg]:size-6",
        "icon-sm": "size-10 [&_svg]:size-5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
)

function Button({
  className,
  variant = "primary",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
