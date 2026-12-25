export const METHODS = ['standard', 'gadol', 'katan', 'siduri', 'atbash'] as const
export type Method = (typeof METHODS)[number]

const ALEF = 'אבגדהוזחטיכלמנסעפצקרשת'
const NUM = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400]
const FINAL: Record<string, [string, number]> = {
  ך: ['כ', 500], ם: ['מ', 600], ן: ['נ', 700], ף: ['פ', 800], ץ: ['צ', 900],
}
export const base = (c: string) => FINAL[c]?.[0] ?? c

/** Drop vowels, cantillation and punctuation; a maqaf or hyphen separates words. */
export function cleanHebrew(s: string): string {
  return s.normalize('NFKD')
    .replace(/[\u0591-\u05bd\u05bf-\u05c7\u0300-\u036f]/g, '')
    .replace(/["'`׳״“”‘’.]/g, '')
    .replace(/[^א-ת]+/g, ' ')
    .trim()
}

export function values(text: string): Record<Method, number> {
  const r = { standard: 0, gadol: 0, katan: 0, siduri: 0, atbash: 0 }
  for (const c of text) {
    const i = ALEF.indexOf(base(c))
    if (i < 0) continue
    r.standard += NUM[i]
    r.gadol += FINAL[c]?.[1] ?? NUM[i]
    r.katan += Number(String(NUM[i])[0])
    r.siduri += i + 1
    r.atbash += NUM[21 - i]
  }
  return r
}

/** 787 -> תשפ״ז */
export function hebrewNumeral(n: number): string {
  let s = ''
  while (n >= 400) { s += 'ת'; n -= 400 }
  if (n >= 100) { s += 'קרש'[Math.floor(n / 100) - 1]; n %= 100 }
  if (n === 15) s += 'טו'
  else if (n === 16) s += 'טז'
  else {
    if (n >= 10) { s += 'יכלמנסעפצ'[Math.floor(n / 10) - 1]; n %= 10 }
    if (n) s += 'אבגדהוזחט'[n - 1]
  }
  return s.length > 1 ? s.slice(0, -1) + '״' + s.slice(-1) : s + '׳'
}
