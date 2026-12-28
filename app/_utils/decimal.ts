import { Prisma } from '@/generated/prisma/client'

/** Decimal places the money and quantity columns store (`Decimal(14,4)`); Postgres rounds anything finer. */
export const AMOUNT_SCALE = 4

// Float arithmetic leaves noise far below the stored scale (0.1 + 0.2 = 0.30000000000000004). That is
// dropped here; a number with real extra digits passes through intact, for validate_line_items to reject.
export function toDecimal(n: number | null | undefined): Prisma.Decimal | null {
  if (n === null || n === undefined) return null
  const rounded = Number(n.toFixed(AMOUNT_SCALE))
  const noise = Math.max(1e-9, Math.abs(n) * Number.EPSILON * 8)
  return new Prisma.Decimal(Math.abs(n - rounded) <= noise ? rounded : n)
}
