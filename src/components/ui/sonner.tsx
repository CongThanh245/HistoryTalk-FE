"use client"

import { Loader2Icon } from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

import { Mascot } from "@/components/mascot/Mascot"

// The hourglass mascot stands in for the type icons: its face carries the tone of the toast.
const mascot = (mood: "happy" | "idle" | "thinking" | "sad") => <Mascot mood={mood} size={32} arms={false} />

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="bottom-right"
      offset={16}
      icons={{
        success: mascot("happy"),
        info: mascot("idle"),
        warning: mascot("thinking"),
        error: mascot("sad"),
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
