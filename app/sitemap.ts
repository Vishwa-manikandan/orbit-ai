import type { MetadataRoute } from "next";
import { siteAddress } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!siteAddress) return [];
  return ["", "/sign-up", "/sign-in", "/privacy", "/terms"].map((path) => ({
    url: `${siteAddress}${path}`,
  }));
}
