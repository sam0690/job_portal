"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, MapPinIcon, SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/use-debounce";

interface JobSearchBarProps {
  initialQuery?: string;
  initialLocation?: string;
  onSearch?: (params: { q: string; location: string }) => void;
  live?: boolean;
  debounceMs?: number;
  isLoading?: boolean;
}

export function JobSearchBar({
  initialQuery = "",
  initialLocation = "",
  onSearch,
  live = false,
  debounceMs = 350,
  isLoading = false,
}: JobSearchBarProps) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [location, setLocation] = useState(initialLocation);

  const debouncedQ = useDebounce(q, debounceMs);
  const debouncedLocation = useDebounce(location, debounceMs);

  const queryInputRef = useRef<HTMLInputElement>(null);
  const locationInputRef = useRef<HTMLInputElement>(null);
  const lastSyncedRef = useRef({ q: initialQuery, location: initialLocation });
  const onSearchRef = useRef(onSearch);

  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  // Sync local input state when URL params change externally (e.g. Clear filters, Back/Forward)
  useEffect(() => {
    if (
      initialQuery !== lastSyncedRef.current.q ||
      initialLocation !== lastSyncedRef.current.location
    ) {
      lastSyncedRef.current = { q: initialQuery, location: initialLocation };
      setQ(initialQuery);
      setLocation(initialLocation);
    }
  }, [initialQuery, initialLocation]);

  // Trigger debounced live search when debounced values diverge from last synced values
  useEffect(() => {
    if (!live || !onSearchRef.current) return;
    const cleanQ = debouncedQ.trim();
    const cleanLoc = debouncedLocation.trim();
    if (
      cleanQ === lastSyncedRef.current.q &&
      cleanLoc === lastSyncedRef.current.location
    ) {
      return;
    }
    lastSyncedRef.current = { q: cleanQ, location: cleanLoc };
    onSearchRef.current({ q: cleanQ, location: cleanLoc });
  }, [debouncedQ, debouncedLocation, live]);

  function handleClearQuery() {
    setQ("");
    queryInputRef.current?.focus();
    if (live && onSearchRef.current) {
      const cleanLoc = location.trim();
      lastSyncedRef.current = { q: "", location: cleanLoc };
      onSearchRef.current({ q: "", location: cleanLoc });
    }
  }

  function handleClearLocation() {
    setLocation("");
    locationInputRef.current?.focus();
    if (live && onSearchRef.current) {
      const cleanQ = q.trim();
      lastSyncedRef.current = { q: cleanQ, location: "" };
      onSearchRef.current({ q: cleanQ, location: "" });
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanQ = q.trim();
    const cleanLoc = location.trim();
    if (onSearch) {
      lastSyncedRef.current = { q: cleanQ, location: cleanLoc };
      onSearch({ q: cleanQ, location: cleanLoc });
      return;
    }
    const qs = new URLSearchParams();
    if (cleanQ) qs.set("q", cleanQ);
    if (cleanLoc) qs.set("location", cleanLoc);
    router.push(`/jobs${qs.toString() ? `?${qs.toString()}` : ""}`);
  }

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      aria-label="Search jobs"
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-2 transition-colors focus-within:border-primary/50 sm:flex-row sm:items-center"
    >
      <div className="relative flex-1">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          ref={queryInputRef}
          type="search"
          aria-label="Job title, keyword, or skill"
          placeholder="Job title, skill, or company..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-10 border-0 bg-transparent pr-16 pl-10 text-sm shadow-none focus-visible:ring-0 [&::-webkit-search-cancel-button]:appearance-none"
        />
        <div className="absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1.5">
          {isLoading ? (
            <Loader2Icon
              className="size-4 animate-spin text-muted-foreground"
              aria-label="Searching jobs"
            />
          ) : null}
          {q ? (
            <button
              type="button"
              onClick={handleClearQuery}
              aria-label="Clear search"
              className="rounded-sm p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />

      <div className="relative sm:w-52">
        <MapPinIcon
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          ref={locationInputRef}
          type="text"
          aria-label="Location"
          placeholder="City or Remote"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className="h-10 border-0 bg-transparent pr-9 pl-10 text-sm shadow-none focus-visible:ring-0"
        />
        {location ? (
          <button
            type="button"
            onClick={handleClearLocation}
            aria-label="Clear location"
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <Button type="submit" size="lg" className="h-10 shrink-0 px-5">
        Search Jobs
      </Button>
    </form>
  );
}
