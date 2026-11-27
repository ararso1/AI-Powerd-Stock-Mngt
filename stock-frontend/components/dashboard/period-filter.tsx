"use client";

import { CalendarRangeIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PERIOD_PRESET_OPTIONS,
  type PeriodPreset,
} from "@/lib/period-range";
import { cn } from "@/lib/utils";

const GROUPS = ["Day", "Week", "Month", "Quarter", "Year", "Custom"] as const;

/** Most-used presets as one-tap chips — keep the bar short on phones. */
const QUICK_PRESETS: PeriodPreset[] = [
  "today",
  "this_week",
  "this_month",
  "this_year",
  "lifetime",
];

function presetLabel(value: PeriodPreset): string {
  return PERIOD_PRESET_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function PeriodFilter({
  value,
  onChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
  className,
  disabled,
}: {
  value: PeriodPreset;
  onChange: (value: PeriodPreset) => void;
  customFrom: string;
  customTo: string;
  onCustomFromChange: (value: string) => void;
  onCustomToChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  const quickActive = QUICK_PRESETS.includes(value);

  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] px-3 py-2.5 sm:px-4",
        className
      )}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <CalendarRangeIcon className="size-3.5 shrink-0 text-[var(--frappe-text-muted)]" />
          <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-[var(--frappe-text-muted)]">
            Period
          </span>
          <Select
            value={value}
            onValueChange={(v) => onChange(v as PeriodPreset)}
            disabled={disabled}
          >
            <SelectTrigger
              size="sm"
              className="h-8 min-w-0 flex-1 border-[var(--frappe-border)] bg-[var(--frappe-bg)]/40 sm:w-[180px] sm:flex-none"
            >
              <SelectValue placeholder="Select period" />
            </SelectTrigger>
            <SelectContent>
              {GROUPS.map((group) => {
                const options = PERIOD_PRESET_OPTIONS.filter(
                  (o) => o.group === group
                );
                return (
                  <SelectGroup key={group}>
                    <SelectLabel>{group}</SelectLabel>
                    {options.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                );
              })}
            </SelectContent>
          </Select>
        </div>

        <div
          className={cn(
            "flex gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] sm:ml-auto sm:pb-0",
            "[&::-webkit-scrollbar]:hidden"
          )}
        >
          {QUICK_PRESETS.map((preset) => {
            const active = value === preset;
            return (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                onClick={() => onChange(preset)}
                className={cn(
                  "h-7 shrink-0 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap transition",
                  active
                    ? "border-[var(--frappe-primary)] bg-[var(--frappe-primary)] text-white"
                    : "border-[var(--frappe-border)] bg-[var(--frappe-bg)]/30 text-[var(--frappe-text-muted)] hover:border-[var(--frappe-primary)]/50 hover:text-[var(--frappe-text)]",
                  disabled && "pointer-events-none opacity-50"
                )}
              >
                {presetLabel(preset)}
              </button>
            );
          })}
          {!quickActive && value !== "custom" ? (
            <span className="flex h-7 shrink-0 items-center rounded-full border border-[var(--frappe-primary)]/30 bg-[var(--frappe-primary)]/10 px-2.5 text-[11px] font-medium text-[var(--frappe-primary)]">
              {presetLabel(value)}
            </span>
          ) : null}
        </div>
      </div>

      {value === "custom" ? (
        <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[var(--frappe-border)] pt-2.5 sm:flex sm:max-w-md sm:items-end">
          <div className="grid gap-1">
            <Label
              htmlFor="period-custom-from"
              className="text-[11px] text-[var(--frappe-text-muted)]"
            >
              From
            </Label>
            <Input
              id="period-custom-from"
              type="date"
              value={customFrom}
              onChange={(e) => onCustomFromChange(e.target.value)}
              disabled={disabled}
              className="h-8 border-[var(--frappe-border)] bg-[var(--frappe-bg)]/40 text-sm"
            />
          </div>
          <div className="grid gap-1">
            <Label
              htmlFor="period-custom-to"
              className="text-[11px] text-[var(--frappe-text-muted)]"
            >
              To
            </Label>
            <Input
              id="period-custom-to"
              type="date"
              value={customTo}
              min={customFrom || undefined}
              onChange={(e) => onCustomToChange(e.target.value)}
              disabled={disabled}
              className="h-8 border-[var(--frappe-border)] bg-[var(--frappe-bg)]/40 text-sm"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
