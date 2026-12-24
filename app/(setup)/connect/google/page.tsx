import { Suspense } from "react";
import { GoogleCallback } from "@/components/google-callback";

export const metadata = { title: "Connecting Google" };

export default function Page() {
  return (
    <Suspense>
      <GoogleCallback />
    </Suspense>
  );
}
