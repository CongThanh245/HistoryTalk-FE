import { toast } from "sonner";

/**
 * Shares a page of the app: the system share sheet where there is one (phones), else the link is copied.
 * `path` is app-relative (e.g. "/events?event=…").
 */
export async function shareLink({ path, title, text, copiedHint }: { path: string; title: string; text: string; copiedHint: string }) {
  const url = `${window.location.origin}${path}`;
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Đã sao chép liên kết", { description: copiedHint });
  } catch {
    toast.error("Không sao chép được liên kết", { description: url });
  }
}
