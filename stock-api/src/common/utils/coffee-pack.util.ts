/** Canonical short names for local-market packaged coffee. */

export type PackagedCoffeeKind = 'ROAST' | 'GROUND' | 'PACKAGED';

export function formatPackSizeLabel(sizeKg: number): string {
  if (sizeKg === 0.5) return '0.5 kg';
  if (sizeKg === 1) return '1 kg';
  if (sizeKg === 0.25) return '0.25 kg';
  return `${sizeKg} kg`;
}

export function coffeeNameForKind(kind: PackagedCoffeeKind): string {
  if (kind === 'GROUND') return 'Ground Coffee';
  if (kind === 'ROAST') return 'Roasted Coffee';
  return 'Packaged Coffee';
}

export function packagedCoffeeDisplayName(
  kind: PackagedCoffeeKind,
  packSizeKg: number,
): string {
  return `${coffeeNameForKind(kind)} ${formatPackSizeLabel(packSizeKg)}`;
}

/** Known retail pack SKUs used by local-market packaging. */
export const LOCAL_PACK_CATALOG: Array<{
  sku: string;
  kind: PackagedCoffeeKind;
  packSizeKg: number;
  description: string;
}> = [
  {
    sku: 'COF-ROAST-1KG',
    kind: 'ROAST',
    packSizeKg: 1,
    description: packagedCoffeeDisplayName('ROAST', 1),
  },
  {
    sku: 'COF-ROAST-500',
    kind: 'ROAST',
    packSizeKg: 0.5,
    description: packagedCoffeeDisplayName('ROAST', 0.5),
  },
  {
    sku: 'COF-GROUND-1KG',
    kind: 'GROUND',
    packSizeKg: 1,
    description: packagedCoffeeDisplayName('GROUND', 1),
  },
  {
    sku: 'COF-GROUND-500',
    kind: 'GROUND',
    packSizeKg: 0.5,
    description: packagedCoffeeDisplayName('GROUND', 0.5),
  },
];
