import { SignUpForm } from "@/components/auth-forms";
import { SignedOut } from "@/components/auth-gate";

export const metadata = { title: "Create your account" };

export default function Page() {
  return (
    <SignedOut>
      <SignUpForm />
    </SignedOut>
  );
}
