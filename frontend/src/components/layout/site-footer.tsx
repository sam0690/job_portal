import Link from "next/link";
import { BriefcaseIcon } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="border-t bg-card text-sm text-muted-foreground">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div className="flex flex-col gap-3">
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold text-foreground"
          >
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <BriefcaseIcon className="size-3.5" aria-hidden="true" />
            </span>
            <span>TechSphere</span>
          </Link>
          <p className="text-xs leading-relaxed">
            Curated career opportunities, private CV management, and practical
            technical courses managed by TechSphere.
          </p>
        </div>

        <div className="flex flex-col gap-2 text-xs">
          <span className="font-semibold text-foreground">Opportunities</span>
          <Link href="/jobs" className="hover:text-foreground">
            Browse Jobs
          </Link>
          <Link href="/courses" className="hover:text-foreground">
            Course Catalog
          </Link>
          <Link href="/dashboard/profile" className="hover:text-foreground">
            Candidate Profile
          </Link>
          <Link href="/dashboard/cvs" className="hover:text-foreground">
            Manage CVs
          </Link>
        </div>

        <div className="flex flex-col gap-2 text-xs">
          <span className="font-semibold text-foreground">Platform</span>
          <Link href="/about" className="hover:text-foreground">
            About TechSphere
          </Link>
          <Link href="/contact" className="hover:text-foreground">
            Contact Us
          </Link>
        </div>

        <div className="flex flex-col gap-2 text-xs">
          <span className="font-semibold text-foreground">Legal &amp; Privacy</span>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms of Service
          </Link>
          <Link href="/dashboard/privacy" className="hover:text-foreground">
            Consent Preferences
          </Link>
        </div>
      </div>

      <div className="border-t py-4 text-xs">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span>&copy; {new Date().getFullYear()} TechSphere Portal. All rights reserved.</span>
          <span>Admin-Managed Job &amp; Course Platform</span>
        </div>
      </div>
    </footer>
  );
}
