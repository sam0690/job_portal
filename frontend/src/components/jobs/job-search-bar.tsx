"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MapPinIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface JobSearchBarProps {
  initialQuery?: string;
  initialLocation?: string;
  onSearch?: (params: { q: string; location: string }) => void;
}

export function JobSearchBar({
  initialQuery = "",
  initialLocation = "",
  onSearch,
}: JobSearchBarProps) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [location, setLocation] = useState(initialLocation);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanQ = q.trim();
    const cleanLoc = location.trim();
    if (onSearch) {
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
      className="flex flex-col gap-2 rounded-lg border bg-card p-2 shadow-xs sm:flex-row sm:items-center"
    >
      <div className="relative flex-1">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Job title, keyword, or skill"
          placeholder="Job title, skill, or company..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="border-0 pl-9 shadow-none focus-visible:ring-0"
        />
      </div>

      <div className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />

      <div className="relative sm:w-52">
        <MapPinIcon
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="text"
          aria-label="Location"
          placeholder="City or Remote"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className="border-0 pl-9 shadow-none focus-visible:ring-0"
        />
      </div>

      <Button type="submit" className="shrink-0">
        Search Jobs
      </Button>
    </form>
  );
}
