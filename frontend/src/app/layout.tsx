import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteHeader } from "@/components/layout/site-header";
import { AuthProvider } from "@/components/providers/auth-provider";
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
          <AuthProvider>
            <SiteHeader />
            <main className="flex-1">{children}</main>
            <footer className="border-t py-6 text-xs text-muted-foreground">
              <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 sm:px-6">
                <span>TechSphere Job &amp; Course Portal</span>
                <span>Milestone 1 · Identity, RBAC &amp; Audit</span>
              </div>
            </footer>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
