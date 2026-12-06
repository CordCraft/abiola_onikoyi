import type { Metadata } from "next";
import { verifySession } from "@/lib/dal";
import InvoiceMaker from "@/components/dashboard/InvoiceMaker";

export const metadata: Metadata = { title: "Invoice maker" };

export default async function InvoicesPage() {
  await verifySession();
  return <InvoiceMaker />;
}
