import type { Metadata } from "next";
import Link from "next/link";
import { verifySession } from "@/lib/dal";
import InvoiceMaker from "@/components/dashboard/InvoiceMaker";
import ReceiptMaker from "@/components/dashboard/ReceiptMaker";

export const metadata: Metadata = { title: "Invoices and receipts" };

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await verifySession();
  const { tab } = await searchParams;
  const active = tab === "receipt" ? "receipt" : "invoice";

  const tabClass = (on: boolean) =>
    `rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
      on ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-900"
    }`;

  return (
    <div>
      <div className="mb-6 inline-flex rounded-lg bg-zinc-200 p-1 print:hidden">
        <Link href="/dashboard/invoices" className={tabClass(active === "invoice")}>
          Invoice
        </Link>
        <Link href="/dashboard/invoices?tab=receipt" className={tabClass(active === "receipt")}>
          Receipt
        </Link>
      </div>
      {active === "invoice" ? <InvoiceMaker /> : <ReceiptMaker />}
    </div>
  );
}
