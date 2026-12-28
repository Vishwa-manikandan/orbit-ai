import type { ReactNode } from "react";
import { contactEmail } from "@/lib/site";

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <article className="max-w-[44rem] py-12 text-fog [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-10 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:tracking-[-0.01em] [&_h2]:text-text [&_li]:mt-2 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
      <h1 className="text-[36px] leading-[44px] font-light tracking-[-0.035em] text-text sm:text-[46px] sm:leading-[54px]">
        {title}
      </h1>
      <p className="text-sm text-muted">Last changed on {updated}</p>
      {children}
    </article>
  );
}

export function Contact() {
  return contactEmail ? (
    <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
  ) : (
    <>the person who gave you access to this Orbit site</>
  );
}
