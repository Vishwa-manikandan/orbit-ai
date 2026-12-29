import { CalendarDays, CheckCheck, Mail, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { HomeRedirect } from "@/components/home-redirect";
import { buttonVariants } from "@/components/ui/button";
import home from "@/screenshots/home.png";
import homeOnPhone from "@/screenshots/home-phone.png";

export const metadata = {
  title: { absolute: "Orbit: your email, calendar and follow-ups in one place" },
  description:
    "Orbit reads your inbox and calendar, tells you what needs you today, and writes the replies. Nothing is sent until you approve it.",
};

const features = [
  {
    icon: Mail,
    title: "Email that needs an answer",
    text: "Orbit finds the messages waiting on you and writes a reply in your words. You can edit it, or write a new email yourself.",
  },
  {
    icon: CalendarDays,
    title: "A calendar without surprises",
    text: "See your week, get a short preparation for each meeting, and hear about clashes before they happen.",
  },
  {
    icon: CheckCheck,
    title: "Follow-ups that stay found",
    text: "Tell Orbit what to remember and when. It shows up on the day it is due.",
  },
];

const promises = [
  "You see the exact recipient and words before an email leaves.",
  "Every step Orbit takes is written down, and you can read it.",
  "You can disconnect Google, download your data, or delete your account at any time.",
];

export default function FrontPage() {
  return (
    <>
      <HomeRedirect />
      <section className="flex flex-col items-start py-14 sm:py-20">
        <h1 className="max-w-3xl text-[40px] leading-[1.08] font-light tracking-[-0.04em] text-balance sm:text-[64px]">
          Know what needs you today
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-8 text-fog">
          Orbit reads your Gmail and Google Calendar, tells you what is waiting, and writes the
          replies. It sends nothing until you approve it.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          <Link href="/sign-up" className={buttonVariants({ variant: "primary", size: "lg" })}>
            Create your account
          </Link>
          <Link href="/sign-in" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Sign in
          </Link>
        </div>
      </section>

      <div className="tile-orange overflow-hidden rounded-3xl p-3 sm:p-8">
        <Image
          src={home}
          alt="The Orbit home screen: a short brief, an email waiting for approval, two number tiles, and today's schedule."
          priority
          sizes="(min-width: 1152px) 1088px, 100vw"
          className="hidden h-auto w-full rounded-2xl shadow-pop sm:block"
        />
        <Image
          src={homeOnPhone}
          alt="The Orbit home screen on a phone: a short brief and an email waiting for approval."
          sizes="280px"
          className="mx-auto h-auto w-full max-w-[280px] rounded-3xl shadow-pop sm:hidden"
        />
      </div>

      <section className="mt-16 grid gap-3 md:grid-cols-3">
        {features.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-3xl border border-edge bg-card p-6 shadow-soft">
            <Icon className="size-5" strokeWidth={1.8} />
            <h2 className="mt-4 text-lg leading-6 tracking-[-0.01em]">{title}</h2>
            <p className="mt-2 text-[15px] text-fog">{text}</p>
          </div>
        ))}
      </section>

      <section className="mt-3 grid gap-6 rounded-3xl bg-ink p-6 text-ink-contrast sm:p-10 lg:grid-cols-2">
        <div>
          <ShieldCheck className="size-6" strokeWidth={1.7} />
          <h2 className="mt-4 max-w-sm text-[28px] leading-9 font-light tracking-[-0.03em] sm:text-[36px] sm:leading-[44px]">
            It asks first, every time
          </h2>
        </div>
        <ul className="space-y-4 text-[17px] leading-7">
          {promises.map((text) => (
            <li key={text} className="flex gap-3">
              <CheckCheck className="mt-1 size-5 shrink-0" strokeWidth={1.8} />
              {text}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
