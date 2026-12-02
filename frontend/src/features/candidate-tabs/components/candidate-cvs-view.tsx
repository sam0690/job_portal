"use client";

import { useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  CheckCircle2Icon,
  EyeIcon,
  FileTextIcon,
  FileUpIcon,
  Loader2Icon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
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
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { CandidateShell } from "@/features/candidate-dashboard/components/candidate-shell";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { formatRelativeTime } from "@/features/shared/lib/status-semantics";
import { ApiError } from "@/lib/api-client";
import {
  confirmCVUpload,
  deleteCV,
  fetchMyCVs,
  getCVDownloadUrl,
  requestCVUploadUrl,
  setDefaultCV,
  uploadFileToPresignedUrl,
} from "@/lib/candidate-client";
import type { CandidateCV } from "@/types/candidate";

const MAX_CV_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function CvsContent() {
  const queryClient = useQueryClient();
  const cvsQuery = useSuspenseQuery({
    queryKey: ["candidate-cvs"],
    queryFn: () => fetchMyCVs(),
  });

  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const [previewCv, setPreviewCv] = useState<CandidateCV | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CandidateCV | null>(null);

  const previewQuery = useQuery({
    queryKey: ["cv-preview-url", previewCv?.id],
    queryFn: () => getCVDownloadUrl(previewCv!.id, "inline"),
    enabled: Boolean(previewCv),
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

  const setDefaultMutation = useMutation({
    mutationFn: (cvId: string) => setDefaultCV(cvId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-cvs"] });
      toast.success("Default CV updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to set default CV"
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (cvId: string) => deleteCV(cvId),
    onSuccess: () => {
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["candidate-cvs"] });
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("CV deleted");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to delete CV"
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

      toast.success(`Uploaded ${effectiveTitle} (v${intent.version_number})`);
      setTitle("");
      setSelectedFile(null);
      setUploadProgress(null);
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

  const cvs = cvsQuery.data.filter((cv) => cv.upload_status !== "DELETED");

  return (
    <div className="space-y-6">
      {/* B2 Presigned Upload Dropzone Card */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <CardTitle>Upload PDF Resume</CardTitle>
          <CardDescription>
            Files are encrypted and uploaded directly to private Backblaze B2 storage (PDF only, max 5 MB).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleUpload}
            className="grid gap-4 rounded-xl border border-dashed border-border bg-surface/40 p-4 sm:grid-cols-12 sm:items-end"
          >
            <div className="space-y-1.5 sm:col-span-4">
              <Label htmlFor="vault-cv-title">Version Label (optional)</Label>
              <Input
                id="vault-cv-title"
                placeholder="e.g. Backend Engineer CV"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isUploading}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-5">
              <Label htmlFor="vault-cv-file">Select PDF File</Label>
              <Input
                id="vault-cv-file"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                disabled={isUploading}
                required
              />
            </div>

            <div className="sm:col-span-3">
              <Button
                type="submit"
                className="w-full"
                disabled={!selectedFile || isUploading}
              >
                {isUploading ? (
                  <>
                    <Loader2Icon className="size-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <FileUpIcon className="size-4" />
                    Upload PDF
                  </>
                )}
              </Button>
            </div>

            {uploadProgress !== null ? (
              <div className="space-y-1.5 sm:col-span-12">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Direct B2 upload progress</span>
                  <span>{uploadProgress}%</span>
                </div>
                <Progress value={uploadProgress} className="h-1.5" />
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {/* CV Vault Grid */}
      {cvs.length === 0 ? (
        <EmptyState
          icon={FileTextIcon}
          title="Your CV Vault is empty"
          description="Upload a PDF resume above to unlock 1-click job applications."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cvs.map((cv) => (
            <Card key={cv.id} className="flex flex-col justify-between border-border bg-card">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
                      <FileTextIcon className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="truncate text-sm">
                        {cv.title}
                      </CardTitle>
                      <CardDescription className="truncate text-xs">
                        {cv.original_filename}
                      </CardDescription>
                    </div>
                  </div>
                  {cv.is_default ? (
                    <StatusBadge label="Default CV" tone="success" />
                  ) : cv.upload_status !== "VERIFIED" ? (
                    <StatusBadge label={cv.upload_status} tone="warning" />
                  ) : null}
                </div>
              </CardHeader>

              <CardContent className="space-y-3 pt-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>v{cv.version_number}</span>
                  <span>{formatBytes(cv.size_bytes)}</span>
                  <span>{formatRelativeTime(cv.created_at)}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    disabled={cv.upload_status !== "VERIFIED"}
                    onClick={() => setPreviewCv(cv)}
                  >
                    <EyeIcon className="size-3.5" />
                    Preview
                  </Button>

                  {!cv.is_default && cv.upload_status === "VERIFIED" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={setDefaultMutation.isPending}
                      onClick={() => setDefaultMutation.mutate(cv.id)}
                    >
                      <CheckCircle2Icon className="size-3.5" />
                      Set Default
                    </Button>
                  ) : null}

                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${cv.title}`}
                    onClick={() => setDeleteTarget(cv)}
                  >
                    <Trash2Icon className="size-3.5 text-muted-foreground hover:text-rose-600" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Inline PDF Preview Modal */}
      <Dialog
        open={Boolean(previewCv)}
        onOpenChange={(open) => {
          if (!open) setPreviewCv(null);
        }}
      >
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">
              {previewQuery.data?.filename ??
                previewCv?.original_filename ??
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
              previewCv?.original_filename ??
              "CV Preview"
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
              previewCv
                ? () => downloadMutation.mutate(previewCv.id)
                : undefined
            }
            isDownloading={downloadMutation.isPending}
          />
          <DialogFooter>
            <Button size="sm" onClick={() => setPreviewCv(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete CV?</DialogTitle>
            <DialogDescription>
              Remove <strong>{deleteTarget?.title}</strong> (v
              {deleteTarget?.version_number}) from your CV Vault. Existing job
              applications that already used this CV will retain their audit
              snapshot.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
              }}
            >
              Delete CV
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CvsSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-36 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function CandidateCvsView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <CandidateShell
      title="CVs & Resumes"
      description="Upload, preview, and manage versioned PDF resumes in your private Backblaze B2 vault."
    >
      <WidgetBoundary fallback={<CvsSkeleton />} errorTitle="Unable to load CV vault">
        <CvsContent />
      </WidgetBoundary>
    </CandidateShell>
  );
}
