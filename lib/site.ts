/**
 * Facts about this installation that the public pages show. They are built into
 * the web app, so they are public by nature. The README lists them.
 */
export const siteAddress = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || null;
export const operatorName = process.env.NEXT_PUBLIC_OPERATOR_NAME || null;
export const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || null;
