import { Suspense } from "react";
import { ChangeEmail } from "@/components/auth-forms";

export const metadata = { title: "Confirm your new email" };

export default function Page() {
  return (
    <Suspense>
      <ChangeEmail />
    </Suspense>
  );
}
