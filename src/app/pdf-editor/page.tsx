import type { Metadata } from "next";
import { PdfEditor } from "@/components/pdf/PdfEditor";
import { JsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Free PDF Editor: edit text, sign, fill forms",
  description:
    "Edit PDF text, fill forms, sign, highlight, add images, whiteout and reorder pages for free. No sign-up, no watermark, no limits. Your file never leaves your device.",
  alternates: { canonical: "/pdf-editor" },
  openGraph: {
    title: "Free PDF Editor by Abiola Onikoyi",
    description: "Edit text, sign, fill forms and organise pages in your browser. Free, private, no sign-up.",
    url: "https://abiolaonikoyi.com/pdf-editor",
    type: "website",
  },
};

export default function PdfEditorPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Free PDF Editor",
          url: "https://abiolaonikoyi.com/pdf-editor",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Any (runs in the browser)",
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          author: { "@id": "https://abiolaonikoyi.com/#person" },
          featureList: [
            "Edit existing PDF text",
            "Fill PDF forms",
            "Sign PDFs",
            "Highlight, underline and strike through",
            "Add images, shapes and links",
            "Whiteout",
            "Reorder, rotate, delete and merge pages",
            "Page numbers, watermark and compression",
          ],
        }}
      />
      <PdfEditor />
    </>
  );
}
