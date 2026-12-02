"use client";

import type { ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface FilterPillOption {
  label: string;
  value: string;
  count?: number;
}

interface TriageFilterBarProps {
  pills?: FilterPillOption[];
  activeValue?: string;
  onPillChange?: (value: string) => void;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  rightSlot?: ReactNode;
  className?: string;
}

export function TriageFilterBar({
  pills,
  activeValue = "",
  onPillChange,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search...",
  rightSlot,
  className,
}: TriageFilterBarProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between",
        className
      )}
    >
      {pills && pills.length > 0 && onPillChange ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {pills.map((pill) => {
            const active = activeValue === pill.value;
            return (
              <button
                key={pill.value || "__all__"}
                type="button"
                onClick={() => onPillChange(pill.value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{pill.label}</span>
                {pill.count !== undefined ? (
                  <span
                    className={cn(
                      "rounded px-1 text-[10px]",
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {pill.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
        {onSearchChange !== undefined ? (
          <div className="relative w-full sm:max-w-xs">
            <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={searchValue ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 pl-8 text-xs"
            />
          </div>
        ) : null}
        {rightSlot}
      </div>
    </div>
  );
}
