// Shared by the visible FAQ on /pdf-editor and its FAQPage / HowTo structured data.
// Keep the two identical: search engines and AI assistants compare them.

export const PDF_FAQ: { q: string; a: string }[] = [
  {
    q: "Is this PDF editor really free?",
    a: "Yes. There are no accounts, no daily limits, no file size caps and no watermark. Every feature, including signing, OCR and page tools, is free for anyone.",
  },
  {
    q: "Are my files uploaded anywhere?",
    a: "No. Your PDF is opened, edited and saved by your own browser. It is never uploaded to a server, so there is nothing to leak or delete afterwards. Autosave keeps a copy only in your own browser storage.",
  },
  {
    q: "Can I edit the existing text in a PDF?",
    a: "Yes. Choose Text and click any line to change it. The font, size and colour are matched, and you can switch to a whole paragraph, search and replace across the file, or change alignment and line spacing.",
  },
  {
    q: "How do I sign a PDF online for free?",
    a: "Open the PDF, choose Sign, then type, draw or upload your signature and click where it should go. Your initials are made from your typed name. Signatures are remembered on your device only.",
  },
  {
    q: "Can I edit a scanned PDF?",
    a: "Yes. Use Recognise text (OCR) to turn the scanned words into editable, searchable text. It runs on your device. You can also cover parts with whiteout and type on top.",
  },
  {
    q: "Can I fill in and create PDF forms?",
    a: "You can type straight into existing form fields, tick boxes and pick options, jump to the next empty field, and flatten the answers on save. You can also add new text fields and checkboxes to any PDF.",
  },
  {
    q: "Can I black out sensitive information for good?",
    a: "Yes. The Redact tool removes everything under the black box when you save: the page is redrawn as an image, so the hidden text cannot be copied or recovered.",
  },
  {
    q: "What about password protected PDFs?",
    a: "If you know the password you can open and edit them. The pages are saved as images in that case, because the protection cannot be removed in the browser.",
  },
  {
    q: "Does it work on a phone?",
    a: "Yes. It works in any modern browser on iPhone, Android, Mac, Windows and Linux. You can even scan paper with your phone camera and turn it into a PDF.",
  },
];

export const PDF_HOWTO = {
  name: "How to edit a PDF online for free",
  steps: [
    { name: "Open your PDF", text: "Go to abiolaonikoyi.com/pdf-editor and choose a PDF, or drop it on the page. It opens in your browser and is not uploaded." },
    { name: "Edit text", text: "Choose Text and click any line to change it, or click an empty spot to add new text." },
    { name: "Sign, annotate and fill forms", text: "Use Sign, Annotate, Shapes, Stamps and Forms to sign, highlight, comment, redact and fill in fields." },
    { name: "Organise pages", text: "Drag thumbnails to reorder, rotate, crop, delete or insert pages, and drop in more PDFs or photos." },
    { name: "Download", text: "Choose Apply changes, pick any options such as page numbers, a watermark or compression, then download your new PDF." },
  ],
};
