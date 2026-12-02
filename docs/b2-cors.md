# Backblaze B2 Private Bucket CORS Configuration

Our private bucket (`portal-private`) serves direct browser uploads (presigned `PUT`) and inline/attachment CV PDF previews and downloads (presigned `GET` / `HEAD`).

## 1. Backblaze B2 CLI (`b2 bucket update`)

Run the following command (replace `https://your-production-domain.com` with your production Next.js origin):

```bash
b2 bucket update --cors-rules '[
  {
    "corsRuleName": "portal-private-nextjs-cors",
    "allowedOrigins": [
      "http://localhost:3000",
      "https://your-production-domain.com"
    ],
    "allowedOperations": [
      "s3_get",
      "s3_head",
      "s3_put"
    ],
    "allowedHeaders": [
      "authorization",
      "content-type",
      "content-length",
      "range",
      "x-amz-*"
    ],
    "exposeHeaders": [
      "content-length",
      "content-type",
      "content-disposition",
      "etag",
      "accept-ranges",
      "content-range"
    ],
    "maxAgeSeconds": 3600
  }
]' portal-private allPrivate
```

## 2. AWS S3-Compatible CLI (`aws s3api put-bucket-cors`)

If using the AWS CLI against B2's S3-compatible endpoint (e.g. `https://s3.us-east-005.backblazeb2.com`), save `cors.json`:

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": [
        "http://localhost:3000",
        "https://your-production-domain.com"
      ],
      "AllowedMethods": ["GET", "HEAD", "PUT"],
      "AllowedHeaders": [
        "authorization",
        "content-type",
        "content-length",
        "range",
        "x-amz-*"
      ],
      "ExposeHeaders": [
        "content-length",
        "content-type",
        "content-disposition",
        "etag",
        "accept-ranges",
        "content-range"
      ],
      "MaxAgeSeconds": 3600
    }
  ]
}
```

Apply it with:

```bash
aws s3api put-bucket-cors \
  --bucket portal-private \
  --cors-configuration file://cors.json \
  --endpoint-url https://s3.us-east-005.backblazeb2.com
```
