"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Maximize2, Minimize2, XIcon } from "lucide-react"
import { useLanguage } from "@/components/language"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-ink/40 duration-150 backdrop-blur-sm motion-safe:data-open:animate-in motion-safe:data-open:fade-in-0 motion-safe:data-closed:animate-out motion-safe:data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  glance = false,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  glance?: boolean | "workspace"
}) {
  const [expanded, setExpanded] = React.useState(false)
  const { t } = useLanguage()
  const expandLabel = expanded ? t("Back to preview", "पूर्वावलोकनमा फर्कनुहोस्") : t("Expand preview", "पूर्वावलोकन ठूलो बनाउनुहोस्")
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        data-glance={glance === "workspace" ? "workspace" : undefined}
        data-expanded={expanded || undefined}
        data-dialog-controls={glance ? "double" : showCloseButton ? "single" : "none"}
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-1.5rem)] w-full overflow-y-auto overscroll-contain max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-panel border border-brand/20 bg-surface p-6 text-sm text-ink shadow-[0_24px_80px_rgba(14,40,23,0.28)] outline-none duration-150 sm:max-w-md motion-safe:data-open:animate-in motion-safe:data-open:fade-in-0 motion-safe:data-closed:animate-out motion-safe:data-closed:fade-out-0",
          className,
          glance && "transition-none",
          glance === "workspace"
            ? "max-h-none"
            : glance && (expanded ? "top-2 right-2 bottom-2 left-2 h-auto w-auto max-w-none translate-x-0 translate-y-0 content-start sm:max-w-none" : "max-h-[90dvh] sm:max-w-4xl")
        )}
        {...props}
      >
        {(glance || showCloseButton) && <div className={glance === "workspace" ? "absolute right-4 top-4 z-30 flex items-center gap-1" : glance ? "pointer-events-none sticky top-2 z-20 -mb-4 flex h-0 items-start justify-end gap-1" : "pointer-events-none sticky top-0 z-20 -mb-4 flex h-0 items-start justify-end"}>
          {glance && (
            <Button type="button" variant="ghost" size="icon" className="pointer-events-auto bg-surface shadow-xs"
              aria-label={expandLabel} aria-pressed={expanded} title={expandLabel} onClick={() => setExpanded((value) => !value)}>
              {expanded ? <Minimize2 /> : <Maximize2 />}
            </Button>
          )}
          {showCloseButton && (
            <DialogPrimitive.Close
              data-slot="dialog-close"
              render={
                <Button
                  variant="ghost"
                  className={cn("pointer-events-auto rounded-full bg-surface-muted text-ink hover:bg-brand-soft", glance && "pointer-events-auto bg-surface shadow-xs")}
                  size="icon"
                />
              }
            >
              <XIcon className="h-4 w-4 text-ink-muted" />
              <span className="sr-only">{t("Close", "बन्द गर्नुहोस्")}</span>
            </DialogPrimitive.Close>
          )}
        </div>}
        {children}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 border-b border-brand/15 pb-4 pr-20", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  const { t } = useLanguage()
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-6 -mb-6 mt-2 flex flex-col-reverse gap-2 rounded-b-panel border-t border-border bg-surface-muted p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          {t("Close", "बन्द गर्नुहोस्")}
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-xl leading-snug font-semibold text-brand",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm font-normal leading-relaxed text-ink-muted *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-ink",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
