const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats a numeric dataset price in Indian Rupees (en-IN, INR), e.g. ₹1,250.00.
 * Never converts or alters the underlying numeric value.
 */
export function formatINR(amount: number): string {
  return inrFormatter.format(amount);
}
