import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";

const BASE = "https://abiolaonikoyi.com";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let posts: { slug: string; updatedAt: Date }[] = [];
  let lastAchievement: Date | undefined;
  try {
    posts = await prisma.post.findMany({
      where: { published: true },
      select: { slug: true, updatedAt: true },
      orderBy: { publishedAt: "desc" },
    });
  } catch {
    posts = [];
  }
  try {
    const a = await prisma.mentorshipAchievement.findFirst({
      where: { status: "verified" },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    });
    lastAchievement = a?.updatedAt;
  } catch {
    lastAchievement = undefined;
  }
  const latestPost = posts[0]?.updatedAt;

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE, changeFrequency: "monthly", priority: 1 },
    { url: `${BASE}/ai-coach`, changeFrequency: "weekly", priority: 0.95 },
    { url: `${BASE}/mentorship`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${BASE}/mentorship/outcomes`, lastModified: lastAchievement, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/mentorship/join`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/pdf-editor`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/blog`, lastModified: latestPost, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/blog/archive`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${BASE}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];

  const postRoutes: MetadataRoute.Sitemap = posts.map((p) => ({
    url: `${BASE}/blog/${p.slug}`,
    lastModified: p.updatedAt,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  return [...staticRoutes, ...postRoutes];
}
