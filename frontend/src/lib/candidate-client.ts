import { apiFetch } from "@/lib/api-client";
import { authFetch } from "@/lib/auth-client";
import type {
  CandidateCV,
  CandidateEducation,
  CandidateExperience,
  CandidateProfile,
  CandidateProfileUpdatePayload,
  ConsentSummary,
  ConsentType,
  CVDownloadUrlResponse,
  CVUploadIntentResponse,
  EducationPayload,
  ExperiencePayload,
  Skill,
} from "@/types/candidate";

export function fetchMyProfile(): Promise<CandidateProfile> {
  return authFetch<CandidateProfile>("/api/v1/candidates/me/profile");
}

export function updateMyProfile(
  payload: CandidateProfileUpdatePayload
): Promise<CandidateProfile> {
  return authFetch<CandidateProfile>("/api/v1/candidates/me/profile", {
    method: "PUT",
    body: payload,
  });
}

export function addEducation(
  payload: EducationPayload
): Promise<CandidateEducation> {
  return authFetch<CandidateEducation>("/api/v1/candidates/me/educations", {
    method: "POST",
    body: payload,
  });
}

export function deleteEducation(educationId: string): Promise<void> {
  return authFetch<void>(`/api/v1/candidates/me/educations/${educationId}`, {
    method: "DELETE",
  });
}

export function addExperience(
  payload: ExperiencePayload
): Promise<CandidateExperience> {
  return authFetch<CandidateExperience>("/api/v1/candidates/me/experiences", {
    method: "POST",
    body: payload,
  });
}

export function deleteExperience(experienceId: string): Promise<void> {
  return authFetch<void>(`/api/v1/candidates/me/experiences/${experienceId}`, {
    method: "DELETE",
  });
}

export function replaceCandidateSkills(skillIds: string[]): Promise<Skill[]> {
  return authFetch<Skill[]>("/api/v1/candidates/me/skills", {
    method: "PUT",
    body: { skill_ids: skillIds },
  });
}

export function searchSkills(query?: string): Promise<Skill[]> {
  const qs = query ? `?q=${encodeURIComponent(query)}` : "";
  return apiFetch<Skill[]>(`/api/v1/skills${qs}`);
}

export function fetchMyConsents(): Promise<ConsentSummary> {
  return authFetch<ConsentSummary>("/api/v1/candidates/me/consents");
}

export function updateMyConsent(
  consentType: ConsentType,
  granted: boolean
): Promise<ConsentSummary> {
  return authFetch<ConsentSummary>("/api/v1/candidates/me/consents", {
    method: "POST",
    body: { consent_type: consentType, granted },
  });
}

export function deleteMyAccount(password: string): Promise<void> {
  return authFetch<void>("/api/v1/candidates/me", {
    method: "DELETE",
    body: { password },
  });
}

export function fetchMyCVs(): Promise<CandidateCV[]> {
  return authFetch<CandidateCV[]>("/api/v1/cvs");
}

export function requestCVUploadUrl(payload: {
  title: string;
  filename: string;
  content_type: "application/pdf";
  size_bytes: number;
}): Promise<CVUploadIntentResponse> {
  return authFetch<CVUploadIntentResponse>("/api/v1/cvs/upload-url", {
    method: "POST",
    body: payload,
  });
}

export function uploadFileToPresignedUrl(
  uploadUrl: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader("Content-Type", "application/pdf");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Storage upload failed with status ${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error during direct file upload"));
    };

    xhr.send(file);
  });
}

export function confirmCVUpload(cvId: string): Promise<CandidateCV> {
  return authFetch<CandidateCV>(`/api/v1/cvs/${cvId}/confirm`, {
    method: "POST",
  });
}

export function getCVDownloadUrl(
  cvId: string,
  disposition: "inline" | "attachment" = "attachment"
): Promise<CVDownloadUrlResponse> {
  return authFetch<CVDownloadUrlResponse>(
    `/api/v1/cvs/${cvId}/download-url?disposition=${disposition}`
  );
}

export function setDefaultCV(cvId: string): Promise<CandidateCV> {
  return authFetch<CandidateCV>(`/api/v1/cvs/${cvId}/default`, {
    method: "PATCH",
  });
}

export function deleteCV(cvId: string): Promise<void> {
  return authFetch<void>(`/api/v1/cvs/${cvId}`, {
    method: "DELETE",
  });
}
