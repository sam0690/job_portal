import http from "k6/http";
import { check, sleep } from "k6";

const API_BASE = __ENV.API_BASE_URL || "http://localhost:8000";
const WEB_BASE = __ENV.WEB_BASE_URL || "http://localhost:3000";
const DURATION = __ENV.K6_DURATION || "20s";
const SEARCH_VUS = Number(__ENV.K6_SEARCH_VUS || 20);
const SSR_VUS = Number(__ENV.K6_SSR_VUS || 25);

export const options = {
  scenarios: {
    public_job_search: {
      executor: "constant-vus",
      vus: SEARCH_VUS,
      duration: DURATION,
      exec: "jobSearch",
    },
    job_detail_ssr: {
      executor: "constant-vus",
      vus: SSR_VUS,
      duration: DURATION,
      exec: "jobDetailSsr",
    },
    auth_rate_limit_check: {
      executor: "per-vu-iterations",
      vus: 1,
      iterations: 1,
      exec: "authRateLimitCheck",
    },
  },
  thresholds: {
    "http_req_duration{scenario:public_job_search}": ["p(95)<250"],
    "http_req_duration{scenario:job_detail_ssr}": ["p(95)<200"],
    "http_req_failed{scenario:public_job_search}": ["rate<0.01"],
    "http_req_failed{scenario:job_detail_ssr}": ["rate<0.01"],
  },
};

export function jobSearch() {
  const res = http.get(`${API_BASE}/api/v1/jobs?q=python`);
  check(res, {
    "jobs search status is 200": (r) => r.status === 200,
    "jobs search has security header": (r) =>
      r.headers["X-Content-Type-Options"] === "nosniff",
  });
  sleep(0.2);
}

export function jobDetailSsr() {
  const res = http.get(`${WEB_BASE}/jobs/senior-python-fastapi-engineer`);
  check(res, {
    "SSR job detail status is 200": (r) => r.status === 200,
    "SSR contains JobPosting JSON-LD": (r) => r.body && r.body.includes("JobPosting"),
  });
  sleep(0.2);
}

export function authRateLimitCheck() {
  let got429 = false;
  for (let i = 0; i < 20; i++) {
    const res = http.post(
      `${API_BASE}/api/v1/auth/login`,
      JSON.stringify({
        email: "rate-limit-probe@example.com",
        password: "WrongPassword123!",
      }),
      { headers: { "Content-Type": "application/json" } }
    );
    if (res.status === 429) {
      got429 = true;
      check(res, {
        "rate limit includes Retry-After header": (r) =>
          Boolean(r.headers["Retry-After"]),
      });
      break;
    }
  }
  check(null, {
    "auth login rate limit triggered 429": () => got429,
  });
}
