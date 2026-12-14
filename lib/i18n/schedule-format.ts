import type { Language } from "./LanguageContext";

const DAY_EN_TO_ID: Record<string, string> = {
  Monday: "Senin",
  Tuesday: "Selasa",
  Wednesday: "Rabu",
  Thursday: "Kamis",
  Friday: "Jumat",
  Saturday: "Sabtu",
  Sunday: "Minggu",
};

/**
 * Translates backend-formatted schedule strings (e.g. "Every Saturday (09:00 - 10:00) (Weekly)"
 * or "Monday, 2026-12-05 (10:00 - 11:00) (One Day)") according to the active UI language.
 */
export function formatLocalizedSchedule(value: string | null | undefined, language: Language): string {
  if (!value) return "";
  if (language !== "id") return value;

  let text = value;
  text = text.replace(/\bEvery\b/g, "Setiap");
  text = text.replace(/\(One Day\)/g, "(Sekali)");
  text = text.replace(/\(Weekly\)/g, "(Mingguan)");
  for (const [enDay, idDay] of Object.entries(DAY_EN_TO_ID)) {
    text = text.replace(new RegExp(`\\b${enDay}\\b`, "gi"), idDay);
  }
  return text;
}

/**
 * Translates meeting status values ("scheduled", "completed", "cancelled") to EN/ID.
 */
export function translateMeetingStatus(status: string | null | undefined, language: Language): string {
  const key = String(status || "scheduled").trim().toLowerCase();
  if (language === "id") {
    if (key === "completed") return "Selesai";
    if (key === "cancelled" || key === "canceled") return "Dibatalkan";
    return "Terjadwal";
  }
  if (key === "completed") return "Completed";
  if (key === "cancelled" || key === "canceled") return "Cancelled";
  return "Scheduled";
}

/**
 * Formats ISO date/timestamp strings (e.g. "2026-10-13T13:05:17.613Z") cleanly for the active locale.
 */
export function formatLocalizedDateTime(value: string | null | undefined, language: Language): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(language === "id" ? "id-ID" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
