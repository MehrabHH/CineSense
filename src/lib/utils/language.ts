/**
 * Language codes and their display names.
 *
 * Two sources feed the same field and disagree: TMDB returns ISO-639-1 codes ("ko"), while a diary
 * records names ("Korean"). Left alone they become separate facets in the profile, and an
 * explanation ends up reading "it is in it" because `it` is the code for Italian. Everything is
 * normalised to a code on the way in, and rendered as a name on the way out.
 */

const NAME_TO_CODE: Record<string, string> = {
  english: "en", korean: "ko", japanese: "ja", hindi: "hi", bangla: "bn", bengali: "bn",
  mandarin: "zh", chinese: "zh", cantonese: "zh", french: "fr", spanish: "es", german: "de",
  italian: "it", thai: "th", turkish: "tr", tamil: "ta", telugu: "te", malayalam: "ml",
  marathi: "mr", punjabi: "pa", urdu: "ur", russian: "ru", portuguese: "pt", arabic: "ar",
  persian: "fa", farsi: "fa", indonesian: "id", vietnamese: "vi", dutch: "nl", swedish: "sv",
  danish: "da", norwegian: "no", finnish: "fi", polish: "pl", czech: "cs", greek: "el",
  hebrew: "he", ukrainian: "uk", romanian: "ro", hungarian: "hu", nepali: "ne", sinhala: "si",
  filipino: "tl", tagalog: "tl", malay: "ms", swahili: "sw", icelandic: "is",
};

const CODE_TO_NAME: Record<string, string> = {};
for (const [name, code] of Object.entries(NAME_TO_CODE)) {
  // First spelling wins, so "bengali" does not overwrite "bangla" as the display name.
  if (!CODE_TO_NAME[code]) {
    CODE_TO_NAME[code] = name.charAt(0).toUpperCase() + name.slice(1);
  }
}

/** Normalise a language name or code to an ISO-639-1 code. Null when unrecognised. */
export function toLanguageCode(value: string): string | null {
  const key = value.trim().toLowerCase();
  if (!key) return null;
  if (NAME_TO_CODE[key]) return NAME_TO_CODE[key];
  return /^[a-z]{2}$/.test(key) ? key : null;
}

/** Display name for a code, falling back to the code itself in upper case. */
export function languageName(value: string): string {
  const code = toLanguageCode(value) ?? value.trim().toLowerCase();
  return CODE_TO_NAME[code] ?? code.toUpperCase();
}
