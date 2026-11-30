import { redirect } from "next/navigation";
import { ROUTES } from "@/constants/routes";

// Stories live on their context now (section "Kịch bản kể chuyện" of the context page); the old list redirects.
export default function StaffStoriesPage() {
  redirect(ROUTES.STAFF.CONTEXTS);
}
