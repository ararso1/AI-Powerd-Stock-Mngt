/** Canonical short names for local-market packaged coffee sold by the pack. */

export type PackagedCoffeeKind = "ROAST" | "GROUND" | "PACKAGED";

export type PackagedCoffeeMeta = {
  kind: PackagedCoffeeKind;
  packSizeKg: number;
  /** e.g. "Roast coffee 1 kg" */
  displayName: string;
  /** e.g. "Roast coffee" */
  coffeeName: string;
  /** e.g. "1 kg" */
  sizeLabel: string;
};

function round3(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function formatPackSizeLabel(sizeKg: number): string {
  if (sizeKg === 0.5) return "0.5 kg";
  if (sizeKg === 1) return "1 kg";
  if (sizeKg === 0.25) return "0.25 kg";
  return `${sizeKg} kg`;
}

export function coffeeNameForKind(kind: PackagedCoffeeKind): string {
  if (kind === "GROUND") return "Ground Coffee";
  if (kind === "ROAST") return "Roasted Coffee";
  return "Packaged Coffee";
}

/** Sales picker label, e.g. "Roasted Coffee – 1 kg - 500 packs". */
export function packagedCoffeeSaleLabel(
  kind: PackagedCoffeeKind,
  packSizeKg: number,
  packs: number
): string {
  const unit = packs === 1 ? "pack" : "packs";
  const count = Number.isInteger(packs)
    ? String(packs)
    : packs.toFixed(3).replace(/\.?0+$/, "");
  return `${coffeeNameForKind(kind)} – ${formatPackSizeLabel(packSizeKg)} - ${count} ${unit}`;
}

export function packagedCoffeeDisplayName(
  kind: PackagedCoffeeKind,
  packSizeKg: number
): string {
  return `${coffeeNameForKind(kind)} ${formatPackSizeLabel(packSizeKg)}`;
}

/** Infer kind + pack size from SKU / process method / form. */
export function packagedCoffeeMeta(source: {
  sku?: string | null;
  unit?: string | null;
  form?: string | null;
  processMethod?: string | null;
}): PackagedCoffeeMeta | null {
  const sku = source.sku?.trim().toUpperCase() ?? "";
  const method = source.processMethod?.trim() ?? "";
  if (method === "Export store") return null;

  const packaged =
    source.form === "PACKAGED" ||
    source.unit?.toLowerCase() === "pcs" ||
    /-1KG$|-500$|-250$/.test(sku) ||
    /^\d+(\.\d+)?\s*kg$/i.test(method);
  if (!packaged) return null;

  let packSizeKg = 1;
  if (sku.endsWith("-500") || /^0\.5/.test(method)) packSizeKg = 0.5;
  else if (sku.endsWith("-250") || /250\s*g/i.test(method)) packSizeKg = 0.25;
  else {
    const match = method.match(/([\d.]+)\s*kg/i);
    if (match) {
      const parsed = parseFloat(match[1]);
      if (parsed > 0) packSizeKg = parsed;
    } else if (sku.endsWith("-1KG")) {
      packSizeKg = 1;
    }
  }

  let kind: PackagedCoffeeKind = "PACKAGED";
  if (sku.includes("GROUND") || /ground/i.test(method)) kind = "GROUND";
  else if (sku.includes("ROAST") || /roast/i.test(method)) kind = "ROAST";

  return {
    kind,
    packSizeKg,
    coffeeName: coffeeNameForKind(kind),
    sizeLabel: formatPackSizeLabel(packSizeKg),
    displayName: packagedCoffeeDisplayName(kind, packSizeKg),
  };
}

export function stockAvailablePacks(row: {
  quantity: string;
  reservedQuantity?: string | null;
}): number {
  const qty = parseFloat(row.quantity);
  const reserved = parseFloat(row.reservedQuantity ?? "0");
  const available =
    (Number.isFinite(qty) ? qty : 0) -
    (Number.isFinite(reserved) ? Math.max(0, reserved) : 0);
  return Math.max(0, round3(available));
}

export function packsToKg(packs: number, packSizeKg: number) {
  return round3(Math.max(0, packs) * packSizeKg);
}
