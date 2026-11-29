/** Standard Ethiopian-style supplier withholding tax on purchases. */
export const SUPPLIER_WHT_RATE = 0.03;

export type SupplierWhtBreakdown = {
  gross: number;
  whtRate: number;
  whtAmount: number;
  netPayable: number;
};

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Split a purchase gross total into withholding tax and net cash/credit payable.
 * Inventory cost stays at gross; bank out and supplier credit use net.
 */
export function calculateSupplierWht(
  grossInput: number,
  rate: number = SUPPLIER_WHT_RATE
): SupplierWhtBreakdown {
  const gross = Number.isFinite(grossInput)
    ? roundMoney(Math.max(0, grossInput))
    : 0;
  const whtRate = Number.isFinite(rate) && rate > 0 ? rate : 0;
  const whtAmount = roundMoney(gross * whtRate);
  const netPayable = roundMoney(Math.max(0, gross - whtAmount));
  return { gross, whtRate, whtAmount, netPayable };
}

export function formatWhtPercent(rate: number = SUPPLIER_WHT_RATE): string {
  return `${roundMoney(rate * 100)}%`;
}
