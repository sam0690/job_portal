"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRightIcon,
  BookOpenIcon,
  GraduationCapIcon,
  Loader2Icon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { useDebounce } from "@/hooks/use-debounce";
import { fetchPublicCourses } from "@/lib/courses-client";
import { isServiceUnavailableError } from "@/lib/jobs-client";

function CoursesCatalogContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const pricing = (searchParams.get("pricing") ?? "all") as "all" | "free" | "paid";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const [searchInput, setSearchInput] = useState(q);
  const debouncedSearch = useDebounce(searchInput, 350);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastSyncedQueryRef = useRef(q);

  const coursesQuery = useQuery({
    queryKey: ["public-courses", { q, pricing, page }],
    queryFn: ({ signal }) =>
      fetchPublicCourses(
        {
          q: q || undefined,
          pricing,
          page,
          page_size: 12,
        },
        { signal }
      ),
    placeholderData: keepPreviousData,
    retry: false,
  });

  function updateParams(
    updates: Record<string, string>,
    options: { replace?: boolean } = {}
  ) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v && v !== "all") next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in updates)) next.delete("page");
    const url = `/courses${next.toString() ? `?${next.toString()}` : ""}`;
    if (options.replace) {
      router.replace(url, { scroll: false });
    } else {
      router.push(url);
    }
  }

  // Sync local input when URL `q` changes externally (e.g. Reset filters, Back/Forward)
  useEffect(() => {
    if (q !== lastSyncedQueryRef.current) {
      lastSyncedQueryRef.current = q;
      setSearchInput(q);
    }
  }, [q]);

  // Trigger debounced live search
  useEffect(() => {
    const cleanQ = debouncedSearch.trim();
    if (cleanQ === lastSyncedQueryRef.current) return;
    lastSyncedQueryRef.current = cleanQ;
    updateParams({ q: cleanQ }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  function handleClearSearch() {
    setSearchInput("");
    searchInputRef.current?.focus();
    lastSyncedQueryRef.current = "";
    updateParams({ q: "" }, { replace: true });
  }

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    const cleanQ = searchInput.trim();
    lastSyncedQueryRef.current = cleanQ;
    updateParams({ q: cleanQ }, { replace: true });
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-12">
      <PageHeader
        eyebrow="Technical Curriculum"
        title="Course Catalog"
        description="Structured technical courses, lessons, and downloadable resources."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form onSubmit={handleSearch} className="flex max-w-md flex-1 gap-2">
          <div className="relative flex-1">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchInputRef}
              type="search"
              aria-label="Search courses"
              placeholder="Search courses..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="bg-card pr-14 pl-9 [&::-webkit-search-cancel-button]:appearance-none"
            />
            <div className="absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1.5">
              {coursesQuery.isFetching ? (
                <Loader2Icon
                  className="size-4 animate-spin text-muted-foreground"
                  aria-label="Searching courses"
                />
              ) : null}
              {searchInput ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear course search"
                  className="rounded-sm p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>

        <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card p-1">
          {(["all", "free", "paid"] as const).map((tier) => (
            <Button
              key={tier}
              type="button"
              size="sm"
              variant={pricing === tier ? "default" : "ghost"}
              onClick={() => updateParams({ pricing: tier })}
            >
              {tier === "all" ? "All" : tier === "free" ? "Free" : "Paid"}
            </Button>
          ))}
        </div>
      </div>

      {coursesQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : coursesQuery.isError ? (
        isServiceUnavailableError(coursesQuery.error) ? (
          <EmptyState
            icon={GraduationCapIcon}
            title="Course catalog service is not available yet"
            description="The courses API (/api/v1/courses) is not enabled on this backend environment yet. Check back soon or explore your candidate dashboard."
            action={
              <Button variant="outline" onClick={() => coursesQuery.refetch()}>
                Check again
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load courses. Please try again."
            onRetry={() => coursesQuery.refetch()}
          />
        )
      ) : (coursesQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={GraduationCapIcon}
          title="No courses found"
          description="No published courses match your current search or pricing filter."
          action={
            q || pricing !== "all" ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchInput("");
                  router.push("/courses");
                }}
              >
                Reset filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          className={`grid gap-5 transition-opacity sm:grid-cols-2 lg:grid-cols-3 ${
            coursesQuery.isPlaceholderData ? "opacity-60" : "opacity-100"
          }`}
        >
          {coursesQuery.data?.items.map((course) => (
            <Card
              key={course.id}
              className="group flex flex-col justify-between overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40"
            >
              <div>
                {course.thumbnail_url ? (
                  <Link
                    href={`/courses/${course.slug}`}
                    className="block overflow-hidden border-b border-border bg-surface"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={course.thumbnail_url}
                      alt={course.title}
                      className="aspect-video w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </Link>
                ) : null}
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge
                      label={
                        course.is_free
                          ? "Free"
                          : `NPR ${Number(course.price_npr).toLocaleString()}`
                      }
                      tone={course.is_free ? "success" : "info"}
                      className="font-mono tabular-nums"
                    />
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      {course.category ? <span>{course.category}</span> : null}
                      {course.level ? <span>· {course.level}</span> : null}
                    </div>
                  </div>
                  <CardTitle className="pt-2 text-lg tracking-[-0.02em]">
                    <Link
                      href={`/courses/${course.slug}`}
                      className="transition-colors hover:text-primary"
                    >
                      {course.title}
                    </Link>
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    By {course.instructor_name}
                  </p>
                  {course.subtitle ? (
                    <CardDescription className="leading-relaxed">
                      {course.subtitle}
                    </CardDescription>
                  ) : null}
                </CardHeader>
              </div>
              <CardContent className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <BookOpenIcon className="size-3.5" aria-hidden="true" />
                  {course.lessons_count} lessons
                </span>
                <Link
                  href={`/courses/${course.slug}`}
                  className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 group-hover:text-primary hover:underline"
                >
                  View Course
                  <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CoursesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
          <CardListSkeleton count={3} />
        </div>
      }
    >
      <CoursesCatalogContent />
    </Suspense>
  );
}
