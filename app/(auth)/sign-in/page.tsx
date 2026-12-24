import { SignInForm } from "@/components/auth-forms";
import { SignedOut } from "@/components/auth-gate";

export const metadata = { title: "Sign in" };

export default function Page() {
  return (
    <SignedOut>
      <SignInForm />
    </SignedOut>
  );
}
