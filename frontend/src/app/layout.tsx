import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { QueryProvider } from "@/components/providers/query-provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "TechSphere Portal — Jobs & Courses",
    template: "%s | TechSphere Portal",
  },
  description:
    "Curated career opportunities and practical technical courses managed by TechSphere.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <QueryProvider>
          <header className="border-b bg-background">
            <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
              <Link href="/" className="text-sm font-semibold tracking-tight">
                TechSphere Portal
              </Link>
              <nav className="flex items-center gap-6 text-sm text-muted-foreground">
                <span className="cursor-default">Jobs</span>
                <span className="cursor-default">Courses</span>
                <span className="cursor-default">Dashboard</span>
              </nav>
            </div>
          </header>

          <main className="flex-1">{children}</main>

          <footer className="border-t py-6 text-xs text-muted-foreground">
            <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 sm:px-6">
              <span>TechSphere Job &amp; Course Portal</span>
              <span>Milestone 0 Foundation</span>
            </div>
          </footer>
        </QueryProvider>
      </body>
    </html>
  );
}
