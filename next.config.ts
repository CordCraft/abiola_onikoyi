import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // People type the coaching page every which way; send them all to one URL.
  // Sources match case-insensitively, so never list a case variant of
  // "/ai-coach" itself here (it would redirect the page to itself forever).
  async redirects() {
    return ["/aicoach", "/ai_coach", "/ai%20coach", "/coach", "/coaching"].map(
      (source) => ({ source, destination: "/ai-coach", permanent: true }),
    );
  },
  // Capitalised spellings (/AI-coach, /AI-Coach): rewrites match without case
  // and never loop, so the page answers at any capitalisation. Its canonical
  // tag points search engines at /ai-coach.
  async rewrites() {
    return { beforeFiles: [{ source: "/ai-coach", destination: "/ai-coach" }], afterFiles: [], fallback: [] };
  },
};

export default nextConfig;
