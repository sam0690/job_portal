export type PreferredJobType =
  | "FULL_TIME"
  | "PART_TIME"
  | "CONTRACT"
  | "INTERNSHIP"
  | "FREELANCE";

export type ConsentType =
  | "RECRUITMENT_OUTREACH"
  | "PRIVACY_POLICY"
  | "TERMS_OF_SERVICE";

export interface Skill {
  id: string;
  name: string;
  slug: string;
}

export interface CandidateEducation {
  id: string;
  institution: string;
  degree: string;
  field_of_study: string | null;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface CandidateExperience {
  id: string;
  company_name: string;
  job_title: string;
  location: string | null;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface CandidateProfile {
  user_id: string;
  headline: string | null;
  summary: string | null;
  location: string | null;
  years_of_experience: number | null;
  expected_salary_min: number | null;
  expected_salary_max: number | null;
  preferred_job_type: PreferredJobType | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  is_open_to_work: boolean;
  profile_completeness: number;
  educations: CandidateEducation[];
  experiences: CandidateExperience[];
  skills: Skill[];
  created_at: string;
  updated_at: string;
}

export interface CandidateProfileUpdatePayload {
  headline: string | null;
  summary: string | null;
  location: string | null;
  years_of_experience: number | null;
  expected_salary_min: number | null;
  expected_salary_max: number | null;
  preferred_job_type: PreferredJobType | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  is_open_to_work: boolean;
}

export interface EducationPayload {
  institution: string;
  degree: string;
  field_of_study: string | null;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  description: string | null;
}

export interface ExperiencePayload {
  company_name: string;
  job_title: string;
  location: string | null;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  description: string | null;
}

export interface CandidateCV {
  id: string;
  file_id: string;
  title: string;
  version_number: number;
  is_default: boolean;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  sha256_checksum: string | null;
  upload_status: "PENDING" | "VERIFIED" | "FAILED" | "DELETED";
  created_at: string;
  verified_at: string | null;
}

export interface CVUploadIntentResponse {
  cv_id: string;
  file_id: string;
  storage_key: string;
  upload_url: string;
  expires_in: number;
  version_number: number;
}

export interface CVDownloadUrlResponse {
  download_url: string;
  expires_in: number;
  filename: string;
}

export interface ConsentRecord {
  id: string;
  consent_type: ConsentType;
  policy_version: string;
  granted: boolean;
  created_at: string;
}

export interface ConsentSummary {
  recruitment_outreach: boolean;
  privacy_policy: boolean;
  terms_of_service: boolean;
  latest: Record<string, ConsentRecord | null>;
  history: ConsentRecord[];
}
