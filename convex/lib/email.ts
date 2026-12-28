const ADDRESS = /^[^\s<>()[\]\\,;:"@]+@[^\s<>()[\]\\,;:"@]+\.[^\s<>()[\]\\,;:"@]+$/;
const MAX_RECIPIENTS = 20;

export const isEmailAddress = (value: string) => value.length <= 254 && ADDRESS.test(value);

/**
 * "a@x.com, b@y.com" as a clean list without repeats, or the first entry that
 * is not an address.
 */
export function parseRecipients(
  text: string,
): { ok: true; list: string[] } | { ok: false; error: string } {
  const list = [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (list.length === 0) return { ok: false, error: "Add an email address." };
  if (list.length > MAX_RECIPIENTS) {
    return { ok: false, error: `Add up to ${MAX_RECIPIENTS} people.` };
  }
  const wrong = list.find((item) => !isEmailAddress(item));
  return wrong
    ? { ok: false, error: `“${wrong.slice(0, 80)}” isn't an email address.` }
    : { ok: true, list };
}
