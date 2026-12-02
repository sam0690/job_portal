"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircleIcon,
  DownloadIcon,
  ExternalLinkIcon,
  Loader2Icon,
  RefreshCwIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const PdfCanvasViewer = dynamic(() => import("./pdf-canvas-viewer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full flex-col gap-3 p-5">
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="flex-1 w-full" />
    </div>
  ),
});

interface PdfPreviewFrameProps {
  /** Presigned inline PDF URL, or undefined while loading / on error. */
  previewUrl?: string;
  /** Accessible title for the PDF viewer. */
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
 * Shared chromeless single-page PDF viewer with loading skeleton, expired-link
 * / CORS retry fallback, Open in New Tab, and explicit Download PDF actions.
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
  const [renderError, setRenderError] = useState<{
    url: string;
    message: string;
  } | null>(null);

  const activeRenderError =
    previewUrl && renderError?.url === previewUrl ? renderError.message : null;
  const hasError = isError || Boolean(activeRenderError);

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
        className={`relative w-full overflow-hidden rounded-lg border border-border bg-muted/40 ${className}`}
      >
        {hasError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertCircleIcon className="size-6 text-rose-500" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                Unable to load PDF preview
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">
                {activeRenderError ||
                  errorMessage ||
                  "The presigned link may have expired or been blocked by bucket CORS."}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setRenderError(null);
                onRetry();
              }}
            >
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
          <PdfCanvasViewer
            key={previewUrl}
            fileUrl={previewUrl}
            title={title}
            onLoadError={(message) =>
              setRenderError({ url: previewUrl, message })
            }
          />
        )}
      </div>
    </div>
  );
}
