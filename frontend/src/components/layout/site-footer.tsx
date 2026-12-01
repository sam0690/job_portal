import Link from "next/link";
import { BrandMark } from "@/components/layout/brand-mark";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-inv-bg text-inv-foreground">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-5">
          <Link
            href="/"
            className="inline-flex w-fit items-center gap-2.5 text-lg font-medium tracking-tight text-inv-foreground transition-opacity hover:opacity-85"
          >
            <BrandMark className="size-8 ring-1 ring-white/15" />
            <span>TechSphere</span>
          </Link>
          <p className="max-w-sm text-sm leading-relaxed text-inv-muted">
            Curated technical roles, private PDF CV management, and structured
            engineering courses—operated with strict candidate privacy.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 text-sm lg:col-span-2">
          <span className="font-mono text-xs font-medium text-inv-muted">
            Opportunities
          </span>
          <Link
            href="/jobs"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Browse jobs
          </Link>
          <Link
            href="/courses"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Course catalog
          </Link>
          <Link
            href="/dashboard/profile"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Candidate profile
          </Link>
          <Link
            href="/dashboard/cvs"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Manage CVs
          </Link>
        </div>

        <div className="flex flex-col gap-2.5 text-sm lg:col-span-2">
          <span className="font-mono text-xs font-medium text-inv-muted">
            Platform
          </span>
          <Link
            href="/about"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            About TechSphere
          </Link>
          <Link
            href="/contact"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Contact support
          </Link>
        </div>

        <div className="flex flex-col gap-2.5 text-sm lg:col-span-3">
          <span className="font-mono text-xs font-medium text-inv-muted">
            Privacy &amp; legal
          </span>
          <Link
            href="/privacy"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Privacy policy
          </Link>
          <Link
            href="/terms"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Terms of service
          </Link>
          <Link
            href="/dashboard/privacy"
            className="text-inv-foreground/90 transition-colors hover:text-inv-foreground hover:underline underline-offset-4"
          >
            Consent preferences
          </Link>
        </div>
      </div>

      <div className="border-t border-white/15 py-5 text-xs text-inv-muted">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <span>&copy; {new Date().getFullYear()} TechSphere Portal. All rights reserved.</span>
          <span className="font-mono">Verified Jobs &amp; Technical Courses</span>
        </div>
      </div>
    </footer>
  );
}
