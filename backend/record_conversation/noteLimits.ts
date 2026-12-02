export const MAX_FIELD_NOTE_WORDS = 50;
export const MAX_FIELD_NOTE_WORD_CHARS = 25;
export const MAX_FIELD_NOTE_CHARS = 1300;

export function countNoteWords(text: string): number {
  const trimmed = (text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Returns the first word exceeding `maxWordChars`, or `null` if all words fit.
 */
export function findOverlongNoteWord(
  text: string,
  maxWordChars: number = MAX_FIELD_NOTE_WORD_CHARS
): string | null {
  const trimmed = (text || '').trim();
  if (!trimmed) return null;
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.find((word) => word.length > maxWordChars) ?? null;
}

/**
 * Clamps note text to at most `maxWords` words, `maxWordChars` characters per word,
 * and `maxChars` total characters while preserving spacing.
 */
export function sanitizeFieldNoteText(
  text: string,
  maxWords: number = MAX_FIELD_NOTE_WORDS,
  maxWordChars: number = MAX_FIELD_NOTE_WORD_CHARS,
  maxChars: number = MAX_FIELD_NOTE_CHARS
): string {
  if (!text) return '';
  const bounded = text.slice(0, maxChars);
  const parts = bounded.split(/(\s+)/);
  let wordCount = 0;
  let result = '';

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const isWhitespace = i % 2 === 1;

    if (isWhitespace) {
      if (wordCount >= maxWords) break;
      result += part;
    } else if (part.length > 0) {
      if (wordCount >= maxWords) break;
      wordCount++;
      result += part.slice(0, maxWordChars);
    }
  }

  return result.slice(0, maxChars);
}

/**
 * Validates note text against empty, max-word, max-char-per-word, and max-total-char rules.
 * Returns an Indonesian validation message or `null` when valid.
 */
export function validateFieldNoteText(text: string): string | null {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return 'Catatan tidak boleh kosong.';
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length > MAX_FIELD_NOTE_WORDS) {
    return `Catatan melebihi batas maksimal ${MAX_FIELD_NOTE_WORDS} kata (${words.length}/${MAX_FIELD_NOTE_WORDS} kata). Harap ringkas catatan Anda.`;
  }

  const overlongWord = words.find((word) => word.length > MAX_FIELD_NOTE_WORD_CHARS);
  if (overlongWord) {
    return `Setiap kata maksimal ${MAX_FIELD_NOTE_WORD_CHARS} karakter. Kata "${overlongWord.slice(0, 10)}..." melebihi batas.`;
  }

  if (trimmed.length > MAX_FIELD_NOTE_CHARS) {
    return `Catatan melebihi batas maksimal ${MAX_FIELD_NOTE_CHARS} karakter. Harap ringkas catatan Anda.`;
  }

  return null;
}
