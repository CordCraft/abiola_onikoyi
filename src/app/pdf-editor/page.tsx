import type { Metadata } from "next";
import { PdfEditor } from "@/components/pdf/PdfEditor";
import { PDF_FAQ, PDF_HOWTO } from "@/components/pdf/faq";
import { JsonLd, SITE_URL } from "@/lib/seo";

const PAGE_URL = `${SITE_URL}/pdf-editor`;
const DESCRIPTION =
  "Free online PDF editor. Edit existing PDF text, sign, fill and create forms, highlight, comment, redact, OCR scans, add images and reorder, rotate, crop, split or merge pages. No sign-up, no watermark, no limits, and your file never leaves your device.";

export const metadata: Metadata = {
  title: "Free PDF Editor Online: edit text, sign, fill forms, no sign-up",
  description: DESCRIPTION,
  keywords: [
    "free PDF editor",
    "edit PDF online free",
    "edit PDF text",
    "sign PDF free",
    "fill PDF form online",
    "PDF editor no sign up",
    "PDF editor no watermark",
    "redact PDF",
    "OCR PDF online",
    "merge PDF",
    "split PDF",
    "compress PDF",
    "private PDF editor",
  ],
  alternates: { canonical: "/pdf-editor" },
  openGraph: {
    title: "Free PDF Editor: edit, sign and fill PDFs in your browser",
    description: "Edit text, sign, fill forms, redact, OCR and organise pages. Free, private, no sign-up, no watermark.",
    url: PAGE_URL,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Free PDF Editor: edit, sign and fill PDFs in your browser",
    description: "Free, private, no sign-up, no watermark. Files never leave your device.",
  },
};

export default function PdfEditorPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebApplication",
              "@id": `${PAGE_URL}#app`,
              name: "Free PDF Editor",
              alternateName: "Abiola Onikoyi PDF Editor",
              url: PAGE_URL,
              description: DESCRIPTION,
              applicationCategory: "BusinessApplication",
              applicationSubCategory: "PDF editor",
              operatingSystem: "Any (runs in the browser: Windows, macOS, Linux, iOS, Android)",
              browserRequirements: "Requires a modern browser with JavaScript",
              isAccessibleForFree: true,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              author: { "@id": `${SITE_URL}/#person` },
              publisher: { "@id": `${SITE_URL}/#person` },
              featureList: [
                "Edit existing PDF text, line by line or as whole paragraphs",
                "Search and replace text across a PDF",
                "Sign PDFs with a typed, drawn or uploaded signature and initials",
                "Fill PDF forms and create new text fields and checkboxes",
                "OCR: make scanned PDFs editable and searchable",
                "Highlight, underline, strike through, sticky-note comments and stamps",
                "True redaction that removes the hidden content",
                "Add images, shapes, arrows, links, dates and check marks",
                "Whiteout",
                "Reorder, rotate, crop, delete, insert, merge and split pages",
                "Headers, footers, page numbers, text and logo watermarks",
                "Compress, greyscale, resize to A4 or Letter, export images or text",
                "Works offline after loading; files never leave the device",
                "Autosave in the browser",
              ],
            },
            {
              "@type": "FAQPage",
              "@id": `${PAGE_URL}#faq`,
              mainEntity: PDF_FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
            {
              "@type": "HowTo",
              "@id": `${PAGE_URL}#howto`,
              name: PDF_HOWTO.name,
              totalTime: "PT2M",
              estimatedCost: { "@type": "MonetaryAmount", currency: "USD", value: "0" },
              tool: { "@type": "HowToTool", name: "A web browser" },
              step: PDF_HOWTO.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.name, text: s.text, url: `${PAGE_URL}#howto` })),
            },
          ],
        }}
      />
      <PdfEditor />
    </>
  );
}
