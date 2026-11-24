/** Map Devanagari digits without changing punctuation or the stored value. */
export function asciiPhoneDigits(value: string): string {
  return value.replace(/[०-९]/g, (digit) => String("०१२३४५६७८९".indexOf(digit)));
}
