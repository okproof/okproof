const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Validate YYYY-MM-DD without accepting a date that rolls into the following month. */
export function isIsoCalendarDay(text: string): boolean {
  if (!ISO_DAY.test(text)) return false;
  const midnight = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(midnight.getTime()) && midnight.toISOString().slice(0, 10) === text;
}
