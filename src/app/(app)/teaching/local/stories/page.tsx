import { redirect } from "next/navigation";
import { ROUTES } from "@/constants/routes";

// Stories live on their context now (tab "Kịch bản" of the local context editor); the old list redirects.
export default function LocalStoriesPage() {
  redirect(ROUTES.TEACHING.LOCAL);
}
