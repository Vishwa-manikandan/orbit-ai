import { ForgotPasswordForm } from "@/components/auth-forms";
import { SignedOut } from "@/components/auth-gate";

export const metadata = { title: "Forgot password" };

export default function Page() {
  return (
    <SignedOut>
      <ForgotPasswordForm />
    </SignedOut>
  );
}
