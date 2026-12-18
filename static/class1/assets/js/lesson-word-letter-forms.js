/* Show word-builder tiles in the forward-joining form used in the source word. */
const LESSON_WORD_TILE_DUAL_JOINING_LETTERS = new Set([
  "ب", "پ", "ت", "ث", "ج", "چ", "ح", "خ", "س", "ش", "ص", "ض", "ط", "ظ",
  "ع", "غ", "ف", "ق", "ک", "گ", "ل", "م", "ن", "ه", "ی"
]);
const LESSON_WORD_TILE_JOINING_LETTERS = new Set([
  ...LESSON_WORD_TILE_DUAL_JOINING_LETTERS,
  "ا", "آ", "د", "ذ", "ر", "ز", "ژ", "و", "ؤ", "ئ"
]);
const LESSON_WORD_TILE_MARK_PATTERN = /^\p{M}$/u;
const LESSON_WORD_TILE_JOINER_PATTERN = /[\u200c\u200d]/;
const LESSON_WORD_TILE_JOINER_END_PATTERN = /[\u200c\u200d]$/;

function lessonWordTileBase(value) {
  return Array.from(String(value)).find((character) => {
    return !LESSON_WORD_TILE_MARK_PATTERN.test(character) && !LESSON_WORD_TILE_JOINER_PATTERN.test(character);
  }) || "";
}

function lessonWordTileLabel(sound, nextSound) {
  const value = String(sound?.value ?? sound?.label ?? "");
  const label = String(sound?.label ?? value).replace(/[\u200c\u200d]/g, "");
  const base = lessonWordTileBase(value);
  const nextBase = lessonWordTileBase(nextSound?.value ?? nextSound?.label ?? "");

  if (!base || !nextBase || LESSON_WORD_TILE_JOINER_PATTERN.test(value)) return label;
  if (!LESSON_WORD_TILE_DUAL_JOINING_LETTERS.has(base) || !LESSON_WORD_TILE_JOINING_LETTERS.has(nextBase)) return label;
  if (Array.from(value).filter((character) => !LESSON_WORD_TILE_MARK_PATTERN.test(character) && !LESSON_WORD_TILE_JOINER_PATTERN.test(character)).length !== 1) return label;

  const characters = Array.from(label);
  const baseIndex = characters.indexOf(base);
  if (baseIndex === -1) return label;
  let insertionIndex = baseIndex + 1;
  while (insertionIndex < characters.length && LESSON_WORD_TILE_MARK_PATTERN.test(characters[insertionIndex])) insertionIndex += 1;
  characters.splice(insertionIndex, 0, "\u0640");
  return characters.join("");
}

function lessonWordTileLabels(sounds) {
  return (sounds || []).map((sound, index, items) => lessonWordTileLabel(sound, items[index + 1]));
}
