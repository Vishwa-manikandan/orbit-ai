import type { MetadataRoute } from "next";
import { siteAddress } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // The rest needs an account, or a one-time link.
      disallow: [
        "/home",
        "/chat",
        "/inbox",
        "/calendar",
        "/tasks",
        "/approvals",
        "/activity",
        "/settings",
        "/welcome",
        "/connect",
        "/verify-email",
        "/change-email",
        "/reset-password",
      ],
    },
    ...(siteAddress ? { sitemap: `${siteAddress}/sitemap.xml` } : {}),
  };
}
