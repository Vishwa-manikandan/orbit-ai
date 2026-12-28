import { Contact, LegalPage } from "@/components/legal-page";
import { operatorName } from "@/lib/site";

export const metadata = {
  title: "Privacy policy",
  description: "What Orbit stores, why, who else sees it, and how to remove it.",
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="December 28, 2026">
      <p>
        This page says what Orbit stores about you, what it uses it for, who else handles it, and how
        you can take it with you or remove it.
        {operatorName ? ` ${operatorName} runs this site and is responsible for your data.` : ""}{" "}
        For any question, write to <Contact />.
      </p>

      <h2>What Orbit stores</h2>
      <ul>
        <li>
          <strong>Your account:</strong> email address, name, time zone, and a scrambled form of your
          password that can&apos;t be turned back into the password.
        </li>
        <li>
          <strong>What you make in Orbit:</strong> conversations, drafts, follow-ups, events, and
          your decisions about approvals.
        </li>
        <li>
          <strong>What Orbit did:</strong> a history of each request and step.
        </li>
        <li>
          <strong>If you connect Google:</strong> the text, sender, subject and file names of up to 40
          recent inbox conversations, and the events in your main calendar for about the next two
          months. The keys to your Google account are stored encrypted. Files attached to emails are
          fetched only when you download one, and are not stored.
        </li>
      </ul>

      <h2>What it is used for</h2>
      <p>
        Only to run Orbit for you: to show what needs your attention, prepare meetings, write drafts,
        and send or save what you approve. Your data is not sold, not used for advertising, and not
        used to train AI models by Orbit.
      </p>

      <h2>Google user data</h2>
      <p>
        Orbit asks to read your Gmail, to send email for you, and to see and change events in your
        Google Calendar. It sends an email or adds an event only after you press the button that does
        it.
      </p>
      <p>
        Orbit&apos;s use and transfer of information received from Google APIs to any other app will
        adhere to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. People do not read this data, unless you ask for
        help and agree to it, it is needed for security, or the law requires it.
      </p>

      <h2>Who else handles it</h2>
      <ul>
        <li>
          <strong>Convex</strong> stores the data and runs the server.
        </li>
        <li>
          <strong>Resend</strong> delivers account emails, such as the link that confirms your
          address. Those are removed from Orbit&apos;s own storage after about a week.
        </li>
        <li>
          <strong>A language model provider</strong>, only if this site uses one. Settings shows
          whether it does. The parts of an email or calendar that your request needs are sent to it to
          write the answer.
        </li>
        <li>
          <strong>Google</strong>, when you connect it.
        </li>
      </ul>

      <h2>How long it is kept, and how to remove it</h2>
      <ul>
        <li>
          <strong>Email copies</strong> are removed when a conversation leaves your recent inbox,
          unless you have an unsent draft for it.
        </li>
        <li>
          <strong>Disconnecting Google</strong> in Settings ends Orbit&apos;s access and deletes the
          copies it made.
        </li>
        <li>
          <strong>Download your data</strong> in Settings gives you everything in one file.
        </li>
        <li>
          <strong>Deleting your account</strong> in Settings signs you out everywhere at once and
          removes your data from Orbit within about half an hour. Backups at the storage provider can
          hold it for longer.
        </li>
      </ul>

      <h2>Cookies and tracking</h2>
      <p>
        Orbit uses no advertising or analytics cookies. Your browser stores what keeps you signed in
        and whether you use the light or dark theme.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes with it.</p>
    </LegalPage>
  );
}
