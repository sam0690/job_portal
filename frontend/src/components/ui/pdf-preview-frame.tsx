"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  DownloadIcon,
  ExternalLinkIcon,
  Loader2Icon,
  RefreshCwIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface PdfPreviewFrameProps {
  /** Presigned inline PDF URL, or undefined while loading / on error. */
  previewUrl?: string;
  /** Accessible title for the iframe. */
  title: string;
  /** Whether the presigned URL is currently being fetched. */
  isLoading: boolean;
  /** Whether fetching the presigned URL failed. */
  isError: boolean;
  /** Optional error message to display. */
  errorMessage?: string;
  /** Callback to request a fresh presigned URL. */
  onRetry: () => void;
  /** Optional callback for explicit attachment download. */
  onDownload?: () => void;
  /** Whether an explicit download request is currently in flight. */
  isDownloading?: boolean;
  /** Optional height class for the preview container. */
  className?: string;
}

/**
 * Shared inline PDF iframe viewer with loading skeleton, expired-link retry,
 * Open in New Tab, and explicit Download PDF actions.
 */
export function PdfPreviewFrame({
  previewUrl,
  title,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  onDownload,
  isDownloading = false,
  className = "h-[65vh]",
}: PdfPreviewFrameProps) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [erroredUrl, setErroredUrl] = useState<string | null>(null);

  const iframeLoading = Boolean(
    previewUrl && loadedUrl !== previewUrl && erroredUrl !== previewUrl
  );
  const hasError = isError || (Boolean(previewUrl) && erroredUrl === previewUrl);

  return (
    <div className="flex flex-1 flex-col gap-3 min-h-0">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {previewUrl ? (
          <Button variant="outline" size="xs" asChild>
            <a href={previewUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon className="size-3.5" />
              Open in New Tab
            </a>
          </Button>
        ) : null}
        {onDownload ? (
          <Button
            variant="outline"
            size="xs"
            disabled={isLoading || isDownloading}
            onClick={onDownload}
          >
            {isDownloading ? (
              <Loader2Icon className="size-3.5 animate-spin" />
            ) : (
              <DownloadIcon className="size-3.5" />
            )}
            Download PDF
          </Button>
        ) : null}
      </div>

      <div
        className={`relative w-full overflow-hidden rounded-lg border border-border bg-card ${className}`}
      >
        {hasError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertCircleIcon className="size-6 text-rose-500" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                Unable to load PDF preview
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">
                {errorMessage ||
                  "The presigned link may have expired or failed to load."}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCwIcon className="size-3.5" />
              Retry
            </Button>
          </div>
        ) : isLoading || !previewUrl ? (
          <div className="flex h-full flex-col gap-3 p-5">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="flex-1 w-full" />
          </div>
        ) : (
          <>
            {iframeLoading ? (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 bg-card p-5">
                <Skeleton className="h-6 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="flex-1 w-full" />
              </div>
            ) : null}
            <iframe
              key={previewUrl}
              src={previewUrl}
              title={title}
              className="h-full w-full"
              onLoad={() => setLoadedUrl(previewUrl)}
              onError={() => setErroredUrl(previewUrl)}
            />
          </>
        )}
      </div>
    </div>
  );
}
