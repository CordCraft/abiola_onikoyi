import type { MetadataRoute } from "next";

// Public pages are open to search engines AND to AI assistants: both the
// crawlers that build answer indexes (OAI-SearchBot, Claude-SearchBot,
// PerplexityBot) and those that fetch a page when a user asks about it
// (ChatGPT-User, Claude-User, Perplexity-User), plus training crawlers
// (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot) so the
// public profile, writing and mentorship programme are known to models.
// Private areas stay closed to everyone.

const PRIVATE = [
  "/dashboard",
  "/api/",
  "/jarvis",
  "/login",
  "/mentorship/portal",
  "/mentorship/login",
  "/mentorship/application",
  "/mentorship/logout",
  "/ai-coach/booking/",
];

const AI_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot",
  "Applebot-Extended",
  "Bingbot",
  "CCBot",
  "Meta-ExternalAgent",
  "MistralAI-User",
  "DuckAssistBot",
  "cohere-ai",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_AGENTS, allow: ["/", "/llms.txt", "/llms-full.txt"], disallow: PRIVATE },
    ],
    sitemap: "https://abiolaonikoyi.com/sitemap.xml",
    host: "https://abiolaonikoyi.com",
  };
}
