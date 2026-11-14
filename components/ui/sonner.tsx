"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import { useLanguage } from "@/components/language"

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()
  const { t } = useLanguage()

  return (
    <div className="notification-dock">
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      closeButton
      visibleToasts={1}
      position="top-center"
      duration={4000}
      richColors={false}
      swipeDirections={[]}
      containerAriaLabel={t("Notifications", "सूचनाहरू")}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--surface)",
          "--normal-text": "var(--ink)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        closeButtonAriaLabel: t("Dismiss notification", "सूचना हटाउनुहोस्"),
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
    </div>
  )
}

export { Toaster }
