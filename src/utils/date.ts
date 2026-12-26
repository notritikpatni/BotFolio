export type DateInput = Date | string | number;

export const toDate = (value: DateInput): Date => {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date value: ${String(value)}`);
  }

  return date;
};

export const dateTimestamp = (value: DateInput) => toDate(value).getTime();

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/* en-GB abbreviates September as "Sept"; every other month is three letters. */
const threeLetterMonths = (value: string) => value.replace("Sept", "Sep");

export const formatDisplayDate = (value: DateInput) =>
  threeLetterMonths(DISPLAY_DATE_FORMATTER.format(toDate(value)));

const DAY_MONTH_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

/* For lists already grouped under a year heading. */
export const formatDayMonth = (value: DateInput) =>
  threeLetterMonths(DAY_MONTH_FORMATTER.format(toDate(value)));

/* Machine-readable date for <time datetime>. */
export const isoDate = (value: DateInput) =>
  toDate(value).toISOString().slice(0, 10);

const IST_DISPLAY_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const IST_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Kolkata",
});

/* Readwise Books finish dates are stored as IST midnight in UTC (e.g. 18:30Z);
   format in Asia/Kolkata so they never render a day early. */
export const formatIstDisplayDate = (value: DateInput) =>
  threeLetterMonths(IST_DISPLAY_FORMATTER.format(toDate(value)));

export const istIsoDate = (value: DateInput) => {
  const parts = IST_PARTS_FORMATTER.formatToParts(toDate(value));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

export const istYear = (value: DateInput) => Number(istIsoDate(value).slice(0, 4));

/* Calendar day in UTC, the zone every displayed date uses, as a sortable
   number (20261220), so a time of day never makes two dates differ. */
const utcDay = (value: DateInput) => {
  const date = toDate(value);
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
};

/* Updated on a later UTC day than published: the only case the post hero shows. */
export const isLaterUtcDay = (later: DateInput, earlier: DateInput) =>
  utcDay(later) > utcDay(earlier);

/* Schema rule: an updated date may not fall before the publish date. */
export const updatedNotBeforeDate = ({ date, updated }: { date: Date; updated?: Date }) =>
  updated === undefined || utcDay(updated) >= utcDay(date);
