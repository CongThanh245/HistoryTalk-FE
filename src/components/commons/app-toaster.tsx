"use client";

import { usePathname } from "next/navigation";
import { Toaster } from "@/components/ui/sonner";

/** One fixed place for every notice: bottom right, left of the hourglass mascot that stands in that corner. */
export function AppToaster() {
  // Chat keeps its message box and send button at the bottom: notices sit above it there.
  const isChat = usePathname()?.startsWith("/chat/") ?? false;
  return (
    <Toaster
      position="bottom-right"
      offset={{ bottom: isChat ? 150 : 24, right: 104 }}
      mobileOffset={{ bottom: isChat ? 170 : 88 }}
      duration={4000}
      visibleToasts={3}
      closeButton
      richColors={false}
      gap={10}
      toastOptions={{
        classNames: {
          toast: "ht-toast",
          title: "ht-toast-title",
          description: "ht-toast-description",
          closeButton: "ht-toast-close",
          success: "ht-toast--success",
          error: "ht-toast--error",
          warning: "ht-toast--warning",
          info: "ht-toast--info",
        },
      }}
    />
  );
}
