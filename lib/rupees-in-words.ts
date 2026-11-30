const small = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function words(n: number): string {
  if (n < 20) return small[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? "-" + small[n % 10] : "");
  for (const [size, name] of [[10000000, "crore"], [100000, "lakh"], [1000, "thousand"], [100, "hundred"]] as const) {
    if (n >= size) return words(Math.floor(n / size)) + " " + name + (n % size ? " " + words(n % size) : "");
  }
  return "";
}

export function rupeesInWords(amount: number): string {
  const paisa = Math.round(amount * 100);
  if (!Number.isSafeInteger(paisa) || paisa < 0) throw new Error("Amount is outside the supported range.");
  return words(Math.floor(paisa / 100)) + " rupees" + (paisa % 100 ? " and " + words(paisa % 100) + " paisa" : "") + " only";
}
