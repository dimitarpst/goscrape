import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 rounded-2xl bg-surface px-4 text-base text-foreground transition-colors outline-none placeholder:text-quiet focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-40 aria-invalid:ring-2 aria-invalid:ring-error",
        className,
      )}
      {...props}
    />
  )
}

export { Input }
