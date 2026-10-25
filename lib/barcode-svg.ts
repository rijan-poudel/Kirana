/**
 * Lightweight Code 128-B Barcode to SVG Generator
 * Generates crisp, scale-independent vector 1D barcodes for thermal labels & display.
 * Code 128 is universal, supports alphanumeric strings & digits, and is readable by
 * all optical & laser barcode scanners.
 */

// 107 Code 128 patterns (index 0 to 106).
// Each 6-character string represents the widths of alternating bars and spaces (sum = 11 modules).
// The Stop pattern (106) has 7 widths (sum = 13 modules).
const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213", // 0-9
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132", // 10-19
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211", // 20-29
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313", // 30-39
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331", // 40-49
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111", // 50-59
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214", // 60-69
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111", // 70-79
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141", // 80-89
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141", // 90-99
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112", // 100-106 (106 is Stop with 7 widths)
];

const START_CODE_B = 104;
const STOP_CODE = 106;

/**
 * Encodes an ASCII string into Code 128-B modules (binary string '1' for bar, '0' for space)
 */
export function encodeCode128B(text: string): string {
  if (!text) return "";

  // Start with Start Code B
  const indices: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // ASCII 32 to 126 map to values 0 to 94 in Code 128-B
    const val = code >= 32 && code <= 126 ? code - 32 : 0;
    indices.push(val);
    checksum += val * (i + 1);
  }

  // Checksum modulo 103
  const checkDigit = checksum % 103;
  indices.push(checkDigit);
  indices.push(STOP_CODE);

  // Convert pattern widths to binary module string
  let binary = "0000000000"; // 10 modules quiet zone
  for (const idx of indices) {
    const pattern = CODE128_PATTERNS[idx] || "212222";
    let isBar = true;
    for (const wChar of pattern) {
      const width = parseInt(wChar, 10);
      binary += (isBar ? "1" : "0").repeat(width);
      isBar = !isBar;
    }
  }
  binary += "0000000000"; // 10 modules quiet zone
  return binary;
}

export type BarcodeSvgOptions = {
  height?: number;
  barWidth?: number;
  className?: string;
  showText?: boolean;
};

/**
 * Generates an SVG string representation of a Code 128 barcode
 */
export function generateBarcodeSvg(text: string, options?: BarcodeSvgOptions): string {
  const height = options?.height ?? 50;
  const barWidth = options?.barWidth ?? 1.5;
  const binary = encodeCode128B(text);

  const totalWidth = binary.length * barWidth;
  let rects = "";
  let barStart = -1;

  for (let i = 0; i < binary.length; i++) {
    if (binary[i] === "1") {
      if (barStart === -1) barStart = i;
    } else {
      if (barStart !== -1) {
        const x = barStart * barWidth;
        const w = (i - barStart) * barWidth;
        rects += `<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${height}" fill="black" />`;
        barStart = -1;
      }
    }
  }

  if (barStart !== -1) {
    const x = barStart * barWidth;
    const w = (binary.length - barStart) * barWidth;
    rects += `<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${height}" fill="black" />`;
  }

  const textElement = options?.showText
    ? `<text x="${(totalWidth / 2).toFixed(2)}" y="${height + 12}" font-family="monospace" font-size="11" font-weight="bold" text-anchor="middle" fill="black">${text}</text>`
    : "";

  const totalHeight = options?.showText ? height + 16 : height;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth.toFixed(2)} ${totalHeight}" width="${totalWidth.toFixed(2)}" height="${totalHeight}" class="${options?.className || ""}">${rects}${textElement}</svg>`;
}
