export interface PageMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PageMeta;
}

export type WorkMode = "ONSITE" | "REMOTE" | "HYBRID";
export type JobType =
  | "FULL_TIME"
  | "PART_TIME"
  | "CONTRACT"
  | "INTERNSHIP"
  | "FREELANCE";
export type ExperienceLevel = "ENTRY" | "MID" | "SENIOR" | "LEAD";
export type JobStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "PUBLISHED"
  | "EXPIRED"
  | "ARCHIVED";

export interface CompanySummary {
  id: string;
  name: string;
  slug: string;
  industry: string | null;
  location: string | null;
  logo_url: string | null;
}

export interface JobCategory {
  id: string;
  name: string;
  slug: string;
}

export interface JobSummary {
  id: string;
  slug: string;
  title: string;
  company: CompanySummary;
  category: JobCategory | null;
  location: string | null;
  work_mode: WorkMode;
  job_type: JobType;
  experience_level: ExperienceLevel;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  is_salary_visible: boolean;
  is_featured: boolean;
  status: JobStatus;
  published_at: string | null;
  expires_at: string | null;
}

export interface JobDetail extends JobSummary {
  description_html: string;
  requirements_html: string | null;
  responsibilities_html: string | null;
  skills: string[];
  skill_items?: Array<{ id: string; name: string; slug: string }>;
  views_count?: number;
  is_saved?: boolean;
}

export interface CompanyOpenJobItem {
  id: string;
  slug: string;
  title: string;
  location: string | null;
  work_mode: WorkMode;
  job_type: JobType;
  experience_level: ExperienceLevel;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  is_salary_visible: boolean;
  is_featured: boolean;
  published_at: string | null;
}

export interface CompanyPublicDetail extends CompanySummary {
  website_url: string | null;
  description: string | null;
  open_jobs: CompanyOpenJobItem[];
}

export interface AdminCompany extends CompanySummary {
  website_url: string | null;
  description: string | null;
  logo_file_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminJobDetail extends JobDetail {
  created_by: string | null;
  applications_count: number;
  created_at: string;
  updated_at: string;
}

export type ApplicationStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "SHORTLISTED"
  | "INTERVIEW"
  | "OFFERED"
  | "HIRED"
  | "REJECTED"
  | "WITHDRAWN";

export interface JobApplication {
  id: string;
  job_id: string;
  job_title: string;
  job_slug: string;
  company_name: string;
  cv_id: string;
  cv_title: string;
  status: ApplicationStatus;
  cover_letter?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApplicationStatusHistoryItem {
  id: string;
  from_status: ApplicationStatus | null;
  to_status: ApplicationStatus;
  changed_by: string | null;
  changed_by_name: string | null;
  note: string | null;
  created_at: string;
}

export interface CandidateApplicationDetail extends JobApplication {
  history: ApplicationStatusHistoryItem[];
}

export interface AdminApplication extends JobApplication {
  candidate_id: string;
  candidate_name: string;
  candidate_email: string;
  cv_is_deleted: boolean;
  internal_notes: string | null;
}

export interface AdminApplicationDetail extends AdminApplication {
  history: ApplicationStatusHistoryItem[];
}

export interface PresignedDownloadResponse {
  download_url: string;
  expires_in: number;
  filename: string;
}

export interface AdminCandidateSkill {
  id: string;
  name: string;
  slug: string;
}

export interface AdminCandidateSummary {
  user_id: string;
  full_name: string;
  email: string;
  headline: string | null;
  location: string | null;
  years_of_experience: number | null;
  preferred_job_type: string | null;
  is_open_to_work: boolean;
  profile_completeness: number;
  skills: AdminCandidateSkill[];
  default_cv_id: string | null;
  consent_granted_at: string;
}

export interface AdminCandidateCVItem {
  id: string;
  title: string;
  version_number: number;
  is_default: boolean;
  original_filename: string;
  size_bytes: number;
  created_at: string;
}

export interface AdminCandidateDetail extends AdminCandidateSummary {
  summary: string | null;
  expected_salary_min: number | null;
  expected_salary_max: number | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  educations: Array<{
    id: string;
    institution: string;
    degree: string;
    field_of_study: string | null;
    start_date: string;
    end_date: string | null;
    is_current: boolean;
    description: string | null;
  }>;
  experiences: Array<{
    id: string;
    company_name: string;
    job_title: string;
    location: string | null;
    start_date: string;
    end_date: string | null;
    is_current: boolean;
    description: string | null;
  }>;
  cvs: AdminCandidateCVItem[];
}

export interface CourseSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  category: string | null;
  level: string | null;
  price_npr: number;
  is_free: boolean;
  thumbnail_url: string | null;
  lessons_count: number;
  is_published: boolean;
}

export interface CourseModuleItem {
  id: string;
  title: string;
  lessons: Array<{
    id: string;
    title: string;
    is_preview: boolean;
    duration_minutes: number | null;
  }>;
}

export interface CourseDetail extends CourseSummary {
  description_html: string;
  modules: CourseModuleItem[];
}

export interface EnrollmentItem {
  id: string;
  course_id: string;
  course_slug: string;
  course_title: string;
  status: "ACTIVE" | "REVOKED";
  progress_percent: number;
  enrolled_at: string;
}

export interface OrderItem {
  id: string;
  course_id: string;
  course_title: string;
  amount_npr: number;
  provider: string;
  status: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
  created_at: string;
}
