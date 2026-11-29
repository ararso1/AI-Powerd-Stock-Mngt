/** Parse JWT-style durations like `15m`, `6h`, `1d` into milliseconds. */
export function parseDurationMs(value: string | undefined, fallbackMs: number): number {
  const raw = value?.trim();
  if (!raw) return fallbackMs;
  const match = /^(\d+)\s*([smhd])$/i.exec(raw);
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return fallbackMs;
  const unit = match[2].toLowerCase();
  const factor =
    unit === 's'
      ? 1000
      : unit === 'm'
        ? 60_000
        : unit === 'h'
          ? 3_600_000
          : 86_400_000;
  return amount * factor;
}

export function addDuration(
  from: Date,
  value: string | undefined,
  fallbackMs: number,
): Date {
  return new Date(from.getTime() + parseDurationMs(value, fallbackMs));
}
