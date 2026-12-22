/**
 * Table de correspondance Windows-1252 (cp1252) pour la plage C1 (0x80-0x9F).
 *
 * La base espritjdr est encodée en Windows-1252. MySQL la déclare « latin1 »
 * (qui est en réalité cp1252 côté serveur), mais le driver mysql2 décodes les
 * bytes reçus en ISO-8859-1 strict : les bytes 0x80-0x9F deviennent des
 * caractères de contrôle C1 (U+0080-U+009F) invisibles au lieu des caractères
 * typographiques attendus (ex : byte 0x92 = ' U+2019, lu à tort U+0092).
 *
 * Cette table rétablit les caractères corrects.
 */
const WINDOWS_1252_C1: Readonly<Record<number, string>> = {
  0x80: '\u20AC', // € EURO SIGN
  0x82: '\u201A', // ‚ SINGLE LOW-9 QUOTATION MARK
  0x83: '\u0192', // ƒ LATIN SMALL LETTER F WITH HOOK
  0x84: '\u201E', // „ DOUBLE LOW-9 QUOTATION MARK
  0x85: '\u2026', // … HORIZONTAL ELLIPSIS
  0x86: '\u2020', // † DAGGER
  0x87: '\u2021', // ‡ DOUBLE DAGGER
  0x88: '\u02C6', // ˆ MODIFIER LETTER CIRCUMFLEX ACCENT
  0x89: '\u2030', // ‰ PER MILLE SIGN
  0x8A: '\u0160', // Š LATIN CAPITAL LETTER S WITH CARON
  0x8B: '\u2039', // ‹ SINGLE LEFT-POINTING ANGLE QUOTATION MARK
  0x8C: '\u0152', // Œ LATIN CAPITAL LIGATURE OE
  0x8E: '\u017D', // Ž LATIN CAPITAL LETTER Z WITH CARON
  0x91: '\u2018', // ' LEFT SINGLE QUOTATION MARK
  0x92: '\u2019', // ' RIGHT SINGLE QUOTATION MARK (apostrophe typographique)
  0x93: '\u201C', // “ LEFT DOUBLE QUOTATION MARK
  0x94: '\u201D', // ” RIGHT DOUBLE QUOTATION MARK
  0x95: '\u2022', // • BULLET
  0x96: '\u2013', // – EN DASH
  0x97: '\u2014', // — EM DASH
  0x98: '\u02DC', // ˜ SMALL TILDE
  0x99: '\u2122', // ™ TRADE MARK SIGN
  0x9A: '\u0161', // š LATIN SMALL LETTER S WITH CARON
  0x9B: '\u203A', // › SINGLE RIGHT-POINTING ANGLE QUOTATION MARK
  0x9C: '\u0153', // œ LATIN SMALL LIGATURE OE
  0x9E: '\u017E', // ž LATIN SMALL LETTER Z WITH CARON
  0x9F: '\u0178', // Ÿ LATIN CAPITAL LETTER Y WITH DIAERESIS
};

const C1_PATTERN = /[\u0080-\u009F]/g;

/**
 * Corrige les caractères mal décodés provenant d'une source Windows-1252 lue
 * comme ISO-8859-1 : remplace les caractères de contrôle C1 (U+0080-U+009F)
 * par leurs équivalents Windows-1252 (ex : U+0092 → ' U+2019).
 *
 * Les caractères hors plage C1 sont inchangés. Null/undefined sont préservés.
 */
export function fixWindows1252<T extends string | null | undefined>(text: T): T {
  if (text === null || text === undefined) {
    return text;
  }
  return text.replace(C1_PATTERN, (c) => {
    const code = c.codePointAt(0)!;
    return WINDOWS_1252_C1[code] ?? c;
  }) as T;
}
