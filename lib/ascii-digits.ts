/** Map Devanagari digits without changing punctuation or the stored value. */
export function asciiDigits(value: string): string {
  return value.replace(/[०-९]/g, (digit) => String("०१२३४५६७८९".indexOf(digit)));
}
