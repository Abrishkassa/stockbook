export const ADDIS_TIME_ZONE = "Africa/Addis_Ababa";

// Ethiopia has used UTC+3 all year since 1942, with no daylight-saving change. A fixed
// offset matches the backend's Africa/Addis_Ababa day and avoids depending on the host's
// ICU time-zone data for every request.
const ADDIS_OFFSET_MS = 3 * 60 * 60 * 1000;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function addisToday(now: Date = new Date()): string {
  const addis = new Date(now.getTime() + ADDIS_OFFSET_MS);
  const year = addis.getUTCFullYear();
  const month = String(addis.getUTCMonth() + 1).padStart(2, "0");
  const day = String(addis.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function formatAddisDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);

  return `${day} ${MONTHS[month - 1]} ${year}`;
}
