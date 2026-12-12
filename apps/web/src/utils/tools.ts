export function calculateEmi(principal: number, annualRate: number, months: number): number {
  if (
    !Number.isFinite(principal) ||
    !Number.isFinite(annualRate) ||
    !Number.isInteger(months) ||
    principal <= 0 ||
    annualRate < 0 ||
    months <= 0
  ) {
    throw new Error("Invalid EMI inputs");
  }

  const monthlyRate = annualRate / 1200;
  if (monthlyRate === 0) {
    return principal / months;
  }

  const factor = Math.pow(1 + monthlyRate, months);
  return (principal * monthlyRate * factor) / (factor - 1);
}

export function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
