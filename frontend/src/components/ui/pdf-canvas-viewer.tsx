"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

interface PdfCanvasViewerProps {
  /** Presigned Backblaze B2 PDF URL. */
  fileUrl: string;
  /** Accessible document label. */
  title: string;
  /** Called if PDF.js fails to fetch or parse the PDF (e.g. expired URL or CORS). */
  onLoadError: (message: string) => void;
}

/**
 * Chromeless single-page PDF.js canvas viewer that auto-fits the page width
 * to its container and renders a minimal pagination bar only for multi-page PDFs.
 */
export default function PdfCanvasViewer({
  fileUrl,
  title,
  onLoadError,
}: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [documentLoaded, setDocumentLoaded] = useState<boolean>(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = Math.floor(el.clientWidth);
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pageWidth = containerWidth > 32 ? containerWidth - 24 : undefined;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div
        ref={containerRef}
        aria-label={title}
        className="flex-1 overflow-y-auto overflow-x-hidden p-3"
      >
        <Document
          file={fileUrl}
          loading={
            <div className="flex h-full min-h-[340px] flex-col gap-3 p-2">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="min-h-[280px] flex-1 w-full" />
            </div>
          }
          onLoadSuccess={({ numPages: total }) => {
            setNumPages(total);
            setPageNumber(1);
            setDocumentLoaded(true);
          }}
          onLoadError={(err) => {
            setDocumentLoaded(false);
            onLoadError(
              err instanceof Error && err.message
                ? err.message
                : "Failed to load PDF document."
            );
          }}
        >
          {documentLoaded && pageWidth ? (
            <div className="mx-auto flex justify-center">
              <Page
                pageNumber={pageNumber}
                width={pageWidth}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                className="shadow-sm"
                loading={
                  <Skeleton
                    className="w-full"
                    style={{ height: Math.round(pageWidth * 1.414) }}
                  />
                }
              />
            </div>
          ) : null}
        </Document>
      </div>

      {numPages > 1 ? (
        <div className="flex items-center justify-center gap-3 border-t border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
          >
            <ChevronLeftIcon className="size-3.5" />
            Prev
          </Button>
          <span className="tabular-nums">
            Page {pageNumber} of {numPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={pageNumber >= numPages}
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
          >
            Next
            <ChevronRightIcon className="size-3.5" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
