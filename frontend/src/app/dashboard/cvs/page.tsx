"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

const MAX_CV_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function CVsContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const cvsQuery = useQuery({
    queryKey: ["candidate-cvs"],
    queryFn: () => fetchMyCVs(),
    enabled: isAuthenticated,
  });

  const setDefaultMutation = useMutation({
    mutationFn: (cvId: string) => setDefaultCV(cvId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-cvs"] });
      toast.success("Default CV updated");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to set default CV");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (cvId: string) => deleteCV(cvId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-cvs"] });
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("CV deleted");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete CV");
    },
  });

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated || !selectedFile) return;

    if (selectedFile.type !== "application/pdf") {
      toast.error("Only PDF files are supported");
      return;
    }
    if (selectedFile.size <= 0 || selectedFile.size > MAX_CV_BYTES) {
      toast.error("CV file must be between 1 byte and 5 MB");
      return;
    }

    const effectiveTitle = title.trim() || selectedFile.name.replace(/\.pdf$/i, "");

    setIsUploading(true);
    setUploadProgress(0);
    try {
      const intent = await requestCVUploadUrl({
        title: effectiveTitle,
        filename: selectedFile.name,
        content_type: "application/pdf",
        size_bytes: selectedFile.size,
      });

      await uploadFileToPresignedUrl(intent.upload_url, selectedFile, (pct) => {
        setUploadProgress(pct);
      });

      await confirmCVUpload(intent.cv_id);

      setTitle("");
      setSelectedFile(null);
      setUploadProgress(null);
      void queryClient.invalidateQueries({ queryKey: ["candidate-cvs"] });
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("CV uploaded and verified");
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

  async function handleDownload(cvId: string) {
    if (!isAuthenticated) return;
    try {
      const res = await getCVDownloadUrl(cvId);
      window.open(res.download_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to generate download link");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">CVs & Resumes</h1>
        <p className="text-sm text-muted-foreground">
          Upload private PDF CVs (max 5 MB). Verified CVs can be attached to job applications.
        </p>
      </div>

      <DashboardNav />

      <Card>
        <CardHeader>
          <CardTitle>Upload New CV</CardTitle>
          <CardDescription>
            Files are uploaded directly to private Backblaze B2 storage and verified for PDF integrity.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpload} className="flex flex-col gap-4 max-w-lg">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cv-title">CV Title</Label>
              <Input
                id="cv-title"
                placeholder="e.g. Backend Engineer CV 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isUploading}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cv-file">PDF File (max 5 MB)</Label>
              <Input
                id="cv-file"
                type="file"
                accept="application/pdf,.pdf"
                disabled={isUploading}
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              />
            </div>

            {uploadProgress !== null && (
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Uploading to secure storage...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div>
              <Button type="submit" disabled={!selectedFile || isUploading}>
                {isUploading ? "Uploading..." : "Upload PDF CV"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your CVs</CardTitle>
          <CardDescription>
            {(cvsQuery.data ?? []).length} active CV version(s)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {cvsQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading CVs...</p>
          ) : (cvsQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No CVs uploaded yet. Upload your first PDF above.
            </p>
          ) : (
            (cvsQuery.data ?? []).map((cv) => (
              <div
                key={cv.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-md border p-4"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{cv.title}</span>
                    <Badge variant="outline">v{cv.version_number}</Badge>
                    {cv.is_default && <Badge variant="default">Default</Badge>}
                    <Badge
                      variant={
                        cv.upload_status === "VERIFIED"
                          ? "secondary"
                          : cv.upload_status === "FAILED"
                            ? "destructive"
                            : "outline"
                      }
                    >
                      {cv.upload_status}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {cv.original_filename} · {formatBytes(cv.size_bytes)}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {cv.upload_status === "VERIFIED" && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDownload(cv.id)}
                      >
                        Download
                      </Button>
                      {!cv.is_default && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={setDefaultMutation.isPending}
                          onClick={() => setDefaultMutation.mutate(cv.id)}
                        >
                          Set Default
                        </Button>
                      )}
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(cv.id)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function CVsPage() {
  return (
    <RequireAuth>
      <CVsContent />
    </RequireAuth>
  );
}
