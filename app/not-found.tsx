import Link from "next/link";
import { OrbitMark } from "@/components/orbit-mark";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <OrbitMark />
      <h1 className="mt-5 text-[32px] font-light tracking-[-0.03em]">There&apos;s nothing here</h1>
      <p className="mt-1 text-[15px] text-muted">The page may have moved.</p>
      <Link href="/" className={buttonVariants({ variant: "primary", className: "mt-5" })}>
        Go home
      </Link>
    </main>
  );
}
