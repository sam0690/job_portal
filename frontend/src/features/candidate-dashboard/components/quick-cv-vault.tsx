"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  EyeIcon,
  FileTextIcon,
  FileUpIcon,
  Loader2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PdfPreviewFrame } from "@/components/ui/pdf-preview-frame";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  getVerifiedCvs,
  useCandidateCVsSuspense,
} from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";
import { formatRelativeTime } from "@/features/shared/lib/status-semantics";
import { ApiError } from "@/lib/api-client";
import {
  confirmCVUpload,
  getCVDownloadUrl,
  requestCVUploadUrl,
  uploadFileToPresignedUrl,
} from "@/lib/candidate-client";

const MAX_CV_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface QuickCvVaultProps {
  uploadOpen: boolean;
  onUploadOpenChange: (open: boolean) => void;
}

export function QuickCvVault({
  uploadOpen,
  onUploadOpenChange,
}: QuickCvVaultProps) {
  const queryClient = useQueryClient();
  const cvsQuery = useCandidateCVsSuspense();
  const verifiedCvs = getVerifiedCvs(cvsQuery.data);
  const defaultCv =
    verifiedCvs.find((cv) => cv.is_default) ?? verifiedCvs[0] ?? null;

  const [previewOpen, setPreviewOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const previewQuery = useQuery({
    queryKey: ["quick-cv-preview-url", defaultCv?.id],
    queryFn: () => getCVDownloadUrl(defaultCv!.id, "inline"),
    enabled: Boolean(previewOpen && defaultCv),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  const downloadMutation = useMutation({
    mutationFn: (cvId: string) => getCVDownloadUrl(cvId, "attachment"),
    onSuccess: (res) => {
      window.open(res.download_url, "_blank", "noopener,noreferrer");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to download CV"
      );
    },
  });

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;

    if (selectedFile.type !== "application/pdf") {
      toast.error("Only PDF files are supported");
      return;
    }
    if (selectedFile.size <= 0 || selectedFile.size > MAX_CV_BYTES) {
      toast.error("CV file must be between 1 byte and 5 MB");
      return;
    }

    const effectiveTitle =
      title.trim() || selectedFile.name.replace(/\.pdf$/i, "");

    setIsUploading(true);
    setUploadProgress(0);
    try {
      const intent = await requestCVUploadUrl({
        title: effectiveTitle,
        filename: selectedFile.name,
        content_type: "application/pdf",
        size_bytes: selectedFile.size,
      });

      await uploadFileToPresignedUrl(
        intent.upload_url,
        selectedFile,
        (percent) => setUploadProgress(percent)
      );

      await confirmCVUpload(intent.cv_id);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["candidate-cvs"] }),
        queryClient.invalidateQueries({ queryKey: ["candidate-profile"] }),
      ]);

      toast.success(`CV uploaded (v${intent.version_number})`);
      setTitle("");
      setSelectedFile(null);
      setUploadProgress(null);
      onUploadOpenChange(false);
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to upload CV"
      );
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <>
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Quick CV Vault</CardTitle>
              <CardDescription>
                Private PDF resumes via Backblaze B2.
              </CardDescription>
            </div>
            <Link
              href="/dashboard/cvs"
              className="text-xs font-medium text-primary hover:underline"
            >
              Manage ({verifiedCvs.length})
            </Link>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {defaultCv ? (
            <div className="rounded-lg border border-border bg-surface/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <FileTextIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {defaultCv.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      v{defaultCv.version_number} ·{" "}
                      {formatBytes(defaultCv.size_bytes)} ·{" "}
                      {formatRelativeTime(defaultCv.created_at)}
                    </p>
                  </div>
                </div>
                {defaultCv.is_default ? (
                  <StatusBadge label="Default" tone="success" />
                ) : null}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
              No verified PDF CV yet. Upload your resume to enable 1-click apply.
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            {defaultCv ? (
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => setPreviewOpen(true)}
              >
                <EyeIcon className="size-3.5" />
                Preview PDF
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={defaultCv ? "outline" : "default"}
              className="flex-1"
              onClick={() => onUploadOpenChange(true)}
            >
              <FileUpIcon className="size-3.5" />
              Upload New Version
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 1-Click PDF Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">
              {previewQuery.data?.filename ??
                defaultCv?.original_filename ??
                "CV Preview"}
            </DialogTitle>
            <DialogDescription>
              Short-lived private presigned preview link.
            </DialogDescription>
          </DialogHeader>
          <PdfPreviewFrame
            previewUrl={previewQuery.data?.download_url}
            title={
              previewQuery.data?.filename ??
              defaultCv?.original_filename ??
              "CV PDF Preview"
            }
            isLoading={previewQuery.isLoading}
            isError={previewQuery.isError}
            errorMessage={
              previewQuery.error instanceof ApiError
                ? previewQuery.error.message
                : undefined
            }
            onRetry={() => void previewQuery.refetch()}
            onDownload={
              defaultCv
                ? () => downloadMutation.mutate(defaultCv.id)
                : undefined
            }
            isDownloading={downloadMutation.isPending}
          />
          <DialogFooter>
            <Button size="sm" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload New CV Version Modal */}
      <Dialog open={uploadOpen} onOpenChange={onUploadOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload PDF CV</DialogTitle>
            <DialogDescription>
              Uploads directly to private Backblaze B2 storage (max 5 MB).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cv-title-input">Label (optional)</Label>
              <Input
                id="cv-title-input"
                placeholder="e.g. Senior Backend Engineer CV"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isUploading}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cv-file-input">PDF File</Label>
              <Input
                id="cv-file-input"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                disabled={isUploading}
                required
              />
            </div>

            {uploadProgress !== null ? (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Uploading to B2...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <Progress value={uploadProgress} className="h-1.5" />
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onUploadOpenChange(false)}
                disabled={isUploading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!selectedFile || isUploading}
              >
                {isUploading ? (
                  <>
                    <Loader2Icon className="size-3.5 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  "Upload & Verify"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
