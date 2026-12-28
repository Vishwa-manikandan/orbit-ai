"use client";

import {
  useCompleteChangeEmail,
  useCompletePasswordRecovery,
  useCompleteSignUpWithEmailPassword,
  useSignInWithEmailPassword,
  useSignUpWithEmailPassword,
  useStartPasswordRecovery,
} from "@convex-dev/auth/methods/email-password/react";
import { useConvexAuth } from "convex/react";
import { Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { authMessage } from "@/lib/errors";
import { Button, buttonVariants } from "./ui/button";
import { Field, Notice } from "./ui/field";

const PASSWORD_HINT = "At least 10 characters. A few random words work well.";

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-[32px] leading-10 font-light tracking-[-0.03em]">{title}</h1>
      {children && <p className="mt-2 text-[15px] text-muted">{children}</p>}
    </div>
  );
}

function Submit({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
      {pending && <Loader2 className="size-4 animate-spin" />}
      {children}
    </Button>
  );
}

const linkClass = "font-medium text-text underline underline-offset-4";

function useForm(submit: (values: Record<string, string>) => Promise<string | null>) {
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setError(null);
    setError(await submit(values));
  };
  return { error, onSubmit };
}

export function SignInForm() {
  const { signIn, pending } = useSignInWithEmailPassword(api.auth);
  // Signing in changes the session, and the page around this form moves on.
  const { error, onSubmit } = useForm(async ({ email, password }) => {
    const result = await signIn({ email: email.trim(), password });
    return result.status === "error" ? authMessage(result.userError) : null;
  });

  return (
    <>
      <Heading title="Welcome back">Sign in to see your day.</Heading>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Notice>{error}</Notice>
        <Submit pending={pending}>Sign in</Submit>
      </form>
      <div className="mt-6 flex flex-wrap justify-between gap-3 text-sm text-muted">
        <span>
          New here?{" "}
          <Link href="/sign-up" className={linkClass}>
            Create an account
          </Link>
        </span>
        <Link href="/forgot-password" className={linkClass}>
          Forgot password
        </Link>
      </div>
    </>
  );
}

function CheckEmail({ email, children }: { email: string; children: ReactNode }) {
  return (
    <div role="status">
      <span className="mb-5 flex size-12 items-center justify-center rounded-full bg-panel shadow-soft">
        <MailCheck className="size-5" strokeWidth={1.8} />
      </span>
      <Heading title="Check your email">
        We sent a link to <strong className="font-medium text-text">{email}</strong>. {children}
      </Heading>
    </div>
  );
}

export function SignUpForm() {
  const { signUp, pending } = useSignUpWithEmailPassword(api.auth);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { error, onSubmit } = useForm(async (values) => {
    const email = values.email.trim();
    const result = await signUp({ email, password: values.password });
    if (!result.success) return authMessage(result.userError);
    setSentTo(email);
    return null;
  });

  if (sentTo) {
    return (
      <>
        <CheckEmail email={sentTo}>
          Open it in this browser within the hour to finish creating your account.
        </CheckEmail>
        <p className="text-sm text-muted">
          Nothing there? Look in spam, or{" "}
          <button type="button" onClick={() => setSentTo(null)} className={linkClass}>
            try again
          </button>
          .
        </p>
      </>
    );
  }

  return (
    <>
      <Heading title="Create your account">It takes about two minutes to set up.</Heading>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          hint={PASSWORD_HINT}
        />
        <Notice>{error}</Notice>
        <Submit pending={pending}>Create account</Submit>
        <p className="text-[13px] text-muted">
          By creating an account you agree to the{" "}
          <Link href="/terms" className={linkClass}>
            terms
          </Link>{" "}
          and the{" "}
          <Link href="/privacy" className={linkClass}>
            privacy policy
          </Link>
          .
        </p>
      </form>
      <p className="mt-6 text-sm text-muted">
        Already have an account?{" "}
        <Link href="/sign-in" className={linkClass}>
          Sign in
        </Link>
      </p>
    </>
  );
}

function LinkProblem({ message, href, action }: { message: string; href: string; action: string }) {
  return (
    <>
      <Heading title="This link didn't work" />
      <Notice>{message}</Notice>
      <Link href={href} className={buttonVariants({ variant: "primary", size: "lg", className: "mt-5 w-full" })}>
        {action}
      </Link>
    </>
  );
}

export function VerifyEmail() {
  const emailCode = useSearchParams().get("code") ?? "";
  const state = useCompleteSignUpWithEmailPassword(api.auth, { emailCode });
  const router = useRouter();

  useEffect(() => {
    if (state.status === "complete") router.replace("/welcome");
  }, [router, state.status]);

  if (state.status === "error") {
    return (
      <LinkProblem message={authMessage(state.userError)} href="/sign-up" action="Sign up again" />
    );
  }
  return <Heading title="Confirming your email">This takes a moment.</Heading>;
}

/** The end of an email change. The link counts only for the signed-in account. */
export function ChangeEmail() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <Heading title="Confirming your new email" />;
  if (!isAuthenticated) {
    return (
      <LinkProblem
        message="Sign in first, then open the link from the email again."
        href="/sign-in"
        action="Sign in"
      />
    );
  }
  return <FinishChangeEmail />;
}

function FinishChangeEmail() {
  const emailCode = useSearchParams().get("code") ?? "";
  const state = useCompleteChangeEmail(api.auth, { emailCode });

  if (state.status === "error") {
    return (
      <LinkProblem
        message={authMessage(state.userError)}
        href="/settings"
        action="Back to Settings"
      />
    );
  }
  if (state.status !== "complete") {
    return <Heading title="Confirming your new email">This takes a moment.</Heading>;
  }
  return (
    <>
      <Heading title="Your email is changed">Use the new address to sign in from now on.</Heading>
      <Link href="/home" className={buttonVariants({ variant: "primary", size: "lg", className: "w-full" })}>
        Open Orbit
      </Link>
    </>
  );
}

export function ForgotPasswordForm() {
  const { startPasswordRecovery, pending } = useStartPasswordRecovery(api.auth);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { error, onSubmit } = useForm(async (values) => {
    const email = values.email.trim();
    const result = await startPasswordRecovery({ email });
    if (!result.success) return authMessage(result.userError);
    setSentTo(email);
    return null;
  });

  if (sentTo) {
    return <CheckEmail email={sentTo}>Open it in this browser to choose a new password.</CheckEmail>;
  }

  return (
    <>
      <Heading title="Reset your password">We&apos;ll email you a link.</Heading>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
        <Notice>{error}</Notice>
        <Submit pending={pending}>Send the link</Submit>
      </form>
      <p className="mt-6 text-sm">
        <Link href="/sign-in" className={linkClass}>
          Back to sign in
        </Link>
      </p>
    </>
  );
}

export function ResetPasswordForm() {
  const emailCode = useSearchParams().get("code") ?? "";
  const state = useCompletePasswordRecovery(api.auth, { emailCode });
  const router = useRouter();
  const { error, onSubmit } = useForm(async ({ password }) => {
    if (state.status !== "ready") return null;
    const result = await state.completePasswordRecovery({ newPassword: password });
    return result.status === "error" ? authMessage(result.userError) : null;
  });

  useEffect(() => {
    if (state.status === "complete") router.replace("/home");
  }, [router, state.status]);

  if (state.status === "error") {
    return (
      <LinkProblem
        message={authMessage(state.userError)}
        href="/forgot-password"
        action="Send a new link"
      />
    );
  }
  if (state.status !== "ready") return <Heading title="Checking your link" />;

  return (
    <>
      <Heading title="Choose a new password">You&apos;ll be signed in right after.</Heading>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          autoFocus
          hint={PASSWORD_HINT}
        />
        <Notice>{error}</Notice>
        <Submit pending={state.pending}>Save and sign in</Submit>
      </form>
    </>
  );
}
