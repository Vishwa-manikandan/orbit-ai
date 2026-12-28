import Link from "next/link";
import { Contact, LegalPage } from "@/components/legal-page";
import { operatorName } from "@/lib/site";

export const metadata = {
  title: "Terms of use",
  description: "The rules for using Orbit.",
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="December 28, 2026">
      <p>
        These are the rules for using Orbit
        {operatorName ? `, which is run by ${operatorName}` : ""}. By creating an account you agree to
        them. The <Link href="/privacy">privacy policy</Link> explains how your data is handled.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>Use an email address that is yours, and keep your password to yourself.</li>
        <li>Connect only a Google account that you are allowed to connect.</li>
        <li>You can delete your account in Settings at any time.</li>
      </ul>

      <h2>What you send</h2>
      <p>
        Orbit writes drafts and suggests events. You decide what goes out. Read each one before you
        approve it: an approved email is sent from your address, and it is your message.
      </p>

      <h2>Don&apos;t misuse it</h2>
      <p>
        Don&apos;t use Orbit to send spam, to deceive or harm people, to break the law, or to get into
        accounts or systems that aren&apos;t yours. Accounts that do can be closed.
      </p>

      <h2>What to expect</h2>
      <p>
        Orbit can misread an email or a request, and it can be unavailable. Don&apos;t rely on it as
        the only place for something important, such as a legal deadline. It is provided as it is,
        without a promise that it is free of errors, as far as the law allows. This doesn&apos;t limit
        rights that the law gives you.
      </p>

      <h2>Changes and questions</h2>
      <p>
        If these terms change, the date at the top changes with it. For questions, write to{" "}
        <Contact />.
      </p>
    </LegalPage>
  );
}
