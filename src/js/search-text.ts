// 3 characters, or 2 when one is a digit (K2, M6): two letters alone stay too vague while typing.
// Surrounding spaces do not count.
export function isSearchable(text: string | null | undefined): boolean {
  const trimmed = (text ?? '').trim();

  return trimmed.length >= 3 || (trimmed.length === 2 && /\d/.test(trimmed));
}
