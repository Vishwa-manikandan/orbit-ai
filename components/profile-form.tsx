"use client";

import { useMutation } from "convex/react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { useMe } from "./auth-gate";
import { Field, Notice, inputClass } from "./ui/field";

function zones(current: string): string[] {
  const all = Intl.supportedValuesOf("timeZone");
  return all.includes(current) ? all : [current, ...all];
}

/** Name and time zone. Used in the setup steps and in Settings. */
export function ProfileForm({
  children,
  onSaved,
}: {
  /** The submit button. */
  children: ReactNode;
  onSaved?: () => void;
}) {
  const me = useMe();
  const update = useMutation(api.users.updateProfile);
  const id = useId();
  const [timeZone, setTimeZone] = useState(
    () => me.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC",
  );
  const [result, setResult] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name"));
    try {
      await update({ name, timeZone });
      setResult({ tone: "success", text: "Saved." });
      onSaved?.();
    } catch (cause) {
      setResult({ tone: "error", text: messageOf(cause) });
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field
        label="Your name"
        name="name"
        defaultValue={me.name ?? ""}
        autoComplete="name"
        maxLength={80}
        required
        hint="It signs the replies Orbit drafts for you."
      />
      <div>
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-fog">
          Time zone
        </label>
        <select
          id={id}
          value={timeZone}
          onChange={(event) => setTimeZone(event.target.value)}
          className={inputClass}
        >
          {zones(timeZone).map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
      {children}
    </form>
  );
}
