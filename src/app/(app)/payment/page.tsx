import { redirect } from "next/navigation";

/** Breadcrumb parent of /payment/history: no page of its own, so open the order history. */
export default function PaymentIndexPage() {
  redirect("/payment/history");
}
