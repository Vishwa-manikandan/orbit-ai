"use client";

import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowUpRight, Clock, Loader2, MapPin, Pencil, Repeat, Trash2, Users } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { atHour, startOfDay } from "@/convex/lib/time";
import { messageOf } from "@/lib/errors";
import {
  formatDay,
  formatLongDay,
  formatTime,
  fromDateInput,
  toDateInput,
  toTimeInput,
} from "@/lib/format";
import { Button, buttonVariants } from "../ui/button";
import { Field, Notice } from "../ui/field";
import { Modal } from "../ui/modal";

export type CalendarEvent = FunctionReturnType<typeof api.calendar.range>[number];

const HOUR = 3_600_000;

function when(event: CalendarEvent, timeZone: string): string {
  const oneDay = startOfDay(event.start, timeZone) === startOfDay(event.end - 1, timeZone);
  if (event.allDay) {
    return oneDay
      ? `${formatLongDay(event.start, timeZone)}, all day`
      : `${formatDay(event.start, timeZone)} to ${formatDay(event.end - 1, timeZone)}`;
  }
  const from = formatTime(event.start, timeZone);
  const to = formatTime(event.end, timeZone);
  return oneDay
    ? `${formatLongDay(event.start, timeZone)}, ${from} to ${to}`
    : `${formatDay(event.start, timeZone)}, ${from} to ${formatDay(event.end, timeZone)}, ${to}`;
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-muted">{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

export function EventDetails({
  event,
  timeZone,
  onClose,
  onEdit,
}: {
  event: CalendarEvent;
  timeZone: string;
  onClose: () => void;
  onEdit: () => void;
}) {
  const remove = useAction(api.calendar.remove);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = event.source === "orbit" || event.editable;
  const guests = event.attendees.length;

  async function confirmRemove() {
    setBusy(true);
    setError(null);
    try {
      await remove({ eventId: event._id });
      onClose();
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  return (
    <Modal title={event.title} onClose={onClose}>
      <ul className="space-y-3 text-[15px] text-fog">
        <Line icon={<Clock className="size-4.5" />}>{when(event, timeZone)}</Line>
        {event.location && <Line icon={<MapPin className="size-4.5" />}>{event.location}</Line>}
        {guests > 0 && (
          <Line icon={<Users className="size-4.5" />}>
            {event.attendees.map((person) => person.name).join(", ")}
          </Line>
        )}
        {event.recurring && (
          <Line icon={<Repeat className="size-4.5" />}>
            Repeats. Changes here affect only this day.
          </Line>
        )}
      </ul>
      {event.description && (
        <p className="scrollbar-thin mt-4 max-h-48 overflow-y-auto rounded-2xl bg-panel-2 px-4 py-3 text-sm leading-6 break-words whitespace-pre-wrap text-fog">
          {event.description}
        </p>
      )}
      <Notice className="mt-4">{error}</Notice>
      {confirming ? (
        <div className="mt-5 rounded-2xl bg-late-bg p-4">
          <p className="text-sm text-text">
            Delete this event
            {event.source === "google" ? " from Google Calendar" : ""}
            {guests > 0 ? `? Google tells the ${guests === 1 ? "guest" : "guests"} by email.` : "?"}
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" disabled={busy} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() => void confirmRemove()}
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              Delete event
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {editable ? (
            <>
              <Button variant="primary" onClick={onEdit}>
                <Pencil className="size-4" />
                Edit
              </Button>
              <Button variant="danger" onClick={() => setConfirming(true)}>
                <Trash2 className="size-4" />
                Delete
              </Button>
            </>
          ) : (
            <p className="basis-full text-[13px] text-muted">
              Someone else runs this event, so it can only be changed in Google Calendar.
            </p>
          )}
          {event.link && (
            <a
              href={event.link}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "ghost" })}
            >
              Open in Google
              <ArrowUpRight className="size-4" />
            </a>
          )}
        </div>
      )}
    </Modal>
  );
}

export function EventForm({
  event,
  start,
  timeZone,
  google,
  onClose,
}: {
  /** The event to change. Without one, a new event is added. */
  event?: CalendarEvent;
  start: number;
  timeZone: string;
  google: { email: string } | null;
  onClose: (savedOn?: number) => void;
}) {
  const save = useAction(api.calendar.save);
  const inGoogle = event ? event.source === "google" : google !== null;
  const from = event?.start ?? start;
  const to = event?.end ?? start + HOUR;
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [dates, setDates] = useState({
    first: toDateInput(from, timeZone),
    // An all-day event ends at midnight, which belongs to the next day.
    last: toDateInput(event?.allDay ? to - 1 : to, timeZone),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invited = (event?.attendees ?? []).map((person) => person.email.toLowerCase()).join(", ");

  async function submit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const values = Object.fromEntries(new FormData(form.currentTarget)) as Record<string, string>;
    const begin = fromDateInput(dates.first, allDay ? "00:00" : values.from, timeZone);
    const end = allDay
      ? atHour(fromDateInput(dates.last, "00:00", timeZone), 1, 0, timeZone)
      : fromDateInput(dates.last, values.to, timeZone);
    if (end <= begin) return setError("The event has to end after it starts.");
    setBusy(true);
    setError(null);
    try {
      const guests = values.guests?.trim() ?? "";
      await save({
        ...(event ? { eventId: event._id } : {}),
        title: values.title,
        start: begin,
        end,
        allDay,
        location: values.location,
        ...(inGoogle && guests !== invited
          ? { guests: guests.split(/[\s,;]+/).filter(Boolean) }
          : {}),
      });
      onClose(begin);
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  return (
    <Modal title={event ? "Edit event" : "Add an event"} onClose={() => onClose()}>
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Title"
          name="title"
          defaultValue={event?.title}
          maxLength={200}
          required
          autoFocus
        />
        <label className="flex min-h-9 w-fit cursor-pointer items-center gap-3 text-sm font-medium text-fog">
          <input
            type="checkbox"
            checked={allDay}
            onChange={(change) => setAllDay(change.target.checked)}
            className="size-5 accent-ink"
          />
          All day
        </label>
        {/* The dates move together, so a one-day event stays one day. */}
        <div className={allDay ? "space-y-4" : "grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3"}>
          <Field
            label="Starts"
            type="date"
            value={dates.first}
            onChange={({ target: { value } }) => {
              if (!value) return;
              const gap = Date.parse(dates.last) - Date.parse(dates.first);
              const last = new Date(Date.parse(value) + Math.max(0, gap));
              setDates({ first: value, last: last.toISOString().slice(0, 10) });
            }}
            required
          />
          {!allDay && (
            <Field
              label="From"
              name="from"
              type="time"
              defaultValue={event?.allDay ? "09:00" : toTimeInput(from, timeZone)}
              required
            />
          )}
          <Field
            label="Ends"
            type="date"
            value={dates.last}
            min={dates.first}
            onChange={({ target: { value } }) => value && setDates({ ...dates, last: value })}
            required
          />
          {!allDay && (
            <Field
              label="To"
              name="to"
              type="time"
              defaultValue={event?.allDay ? "10:00" : toTimeInput(to, timeZone)}
              required
            />
          )}
        </div>
        <Field
          label="Place, optional"
          name="location"
          defaultValue={event?.location}
          maxLength={300}
        />
        {inGoogle && (
          <Field
            label="Guests, optional"
            name="guests"
            defaultValue={invited}
            placeholder="ana@example.com, bo@example.com"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={2000}
            hint="Google emails them an invitation, and tells them about later changes."
          />
        )}
        <p className="text-[13px] text-muted">
          {inGoogle
            ? event
              ? "This changes the event in Google Calendar too."
              : `Saved to the Google Calendar of ${google?.email}.`
            : google
              ? "This event was made in Orbit and stays in Orbit."
              : "This stays in Orbit. Connect Google in Settings to save events there and invite people."}
        </p>
        <Notice>{error}</Notice>
        <div className="flex justify-end gap-2">
          <Button onClick={() => onClose()}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {event ? "Save changes" : "Add event"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
