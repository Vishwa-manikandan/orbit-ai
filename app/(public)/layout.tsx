import Link from "next/link";
import type { ReactNode } from "react";
import { OrbitMark } from "@/components/orbit-mark";
import { buttonVariants } from "@/components/ui/button";
import { contactEmail, operatorName } from "@/lib/site";

const footerLink = "underline-offset-4 hover:text-text hover:underline";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh p-3 sm:p-5">
      <div className="flex min-h-[calc(100dvh-1.5rem)] flex-col rounded-[28px] border-2 border-edge bg-shell p-4 sm:min-h-[calc(100dvh-2.5rem)] sm:p-6">
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3 rounded-2xl" aria-label="Orbit, front page">
            <OrbitMark />
            <span className="text-lg font-medium tracking-tight">Orbit</span>
          </Link>
          <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
            <Link href="/sign-in" className={buttonVariants({ variant: "ghost" })}>
              Sign in
            </Link>
            <Link href="/sign-up" className={buttonVariants({ variant: "primary" })}>
              Create account
            </Link>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1">{children}</main>
        <footer className="mx-auto mt-16 flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-5 text-sm text-muted">
          <p>{operatorName ? `Orbit, run by ${operatorName}` : "Orbit"}</p>
          <nav aria-label="About" className="flex flex-wrap gap-x-5 gap-y-1">
            <Link href="/privacy" className={footerLink}>
              Privacy
            </Link>
            <Link href="/terms" className={footerLink}>
              Terms
            </Link>
            {contactEmail && (
              <a href={`mailto:${contactEmail}`} className={footerLink}>
                Contact
              </a>
            )}
          </nav>
        </footer>
      </div>
    </div>
  );
}
