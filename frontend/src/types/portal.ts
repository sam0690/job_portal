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

export interface CourseResourceSummary {
  id: string;
  title: string;
  original_filename: string;
  size_bytes: number;
  sort_order: number;
}

export interface CourseSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  category: string | null;
  level: string | null;
  instructor_name: string;
  price_npr: number;
  currency: string;
  is_free: boolean;
  thumbnail_url: string | null;
  lessons_count: number;
  is_published: boolean;
  published_at?: string | null;
}

export interface CourseLessonSummary {
  id: string;
  title: string;
  content_type: "TEXT" | "VIDEO";
  duration_minutes: number | null;
  is_preview: boolean;
  sort_order: number;
  resources_count: number;
}

export interface CourseModuleItem {
  id: string;
  title: string;
  description: string | null;
  sort_order: number;
  lessons: CourseLessonSummary[];
}

export interface CourseDetail extends CourseSummary {
  instructor_bio: string | null;
  description_html: string;
  modules: CourseModuleItem[];
}

export interface CourseLessonContent {
  id: string;
  module_id: string;
  course_id: string;
  course_slug: string;
  title: string;
  content_type: "TEXT" | "VIDEO";
  content_html: string;
  media_url: string | null;
  media_provider: string | null;
  duration_minutes: number | null;
  is_preview: boolean;
  resources: CourseResourceSummary[];
}

export interface AdminCourseLesson {
  id: string;
  module_id: string;
  title: string;
  content_type: "TEXT" | "VIDEO";
  content_html: string;
  media_url: string | null;
  media_provider: string | null;
  duration_minutes: number | null;
  is_preview: boolean;
  sort_order: number;
  resources: CourseResourceSummary[];
  created_at: string;
  updated_at: string;
}

export interface AdminCourseModule {
  id: string;
  course_id: string;
  title: string;
  description: string | null;
  sort_order: number;
  lessons: AdminCourseLesson[];
  created_at: string;
  updated_at: string;
}

export interface AdminCourseDetail extends CourseSummary {
  instructor_bio: string | null;
  description_html: string;
  thumbnail_file_id: string | null;
  modules: AdminCourseModule[];
  created_at: string;
  updated_at: string;
}

export interface CourseUploadIntentResponse {
  file_id: string;
  upload_url: string;
  storage_key: string;
  expires_in_seconds: number;
}

export interface EnrollmentItem {
  id: string;
  course_id: string;
  course_slug: string;
  course_title: string;
  instructor_name: string;
  thumbnail_url: string | null;
  lessons_count: number;
  status: "ACTIVE" | "REVOKED";
  progress_percent: number;
  enrolled_at: string;
  completed_at: string | null;
}

export interface LearningCourseData {
  enrollment: EnrollmentItem;
  course: CourseDetail;
  completed_lesson_ids: string[];
}

export interface LessonProgressResponse {
  course_id: string;
  lesson_id: string;
  is_completed: boolean;
  progress_percent: number;
  completed_at: string | null;
  completed_lesson_ids: string[];
}

export type PaymentProvider = "ESEWA" | "KHALTI" | "MANUAL_BANK";
export type OrderStatus = "PENDING" | "PAID" | "FAILED" | "REFUNDED" | "CANCELLED";

export interface PaymentTransactionItem {
  id: string;
  provider: PaymentProvider;
  provider_ref: string | null;
  event_type: string;
  status: "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";
  amount_npr: number;
  created_at: string;
}

export interface OrderItem {
  id: string;
  order_number: string;
  user_id: string;
  course_id: string;
  course_slug: string;
  course_title: string;
  amount_npr: number;
  currency: string;
  provider: PaymentProvider;
  status: OrderStatus;
  manual_reference: string | null;
  manual_note: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  refund_reason: string | null;
  created_at: string;
  updated_at: string;
  user_name?: string | null;
  user_email?: string | null;
  transactions?: PaymentTransactionItem[];
}

export interface ManualBankInstructions {
  bank_name: string;
  account_name: string;
  account_number: string;
  branch: string;
  reference_code: string;
  amount_npr: number;
}

export interface OrderInitiationResponse {
  order: OrderItem;
  redirect_url: string | null;
  form_action_url: string | null;
  form_fields: Record<string, string> | null;
  manual_instructions: ManualBankInstructions | null;
}

export interface PaymentVerifyResponse {
  order: OrderItem;
  enrollment_id: string | null;
  already_processed: boolean;
}
