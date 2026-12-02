import asyncio
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import TYPE_CHECKING, Annotated, Literal

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from fastapi import Depends, Request

from app.core.config import Settings
from app.core.exceptions import NotFoundError, ServiceUnavailableError

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client

BucketType = Literal["PRIVATE", "PUBLIC"]
ContentDisposition = Literal["inline", "attachment"]

_FILENAME_SAFE_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str, *, fallback: str = "document.pdf") -> str:
    """Normalize a user-supplied filename for safe Content-Disposition headers."""
    cleaned = _FILENAME_SAFE_RE.sub("_", filename.strip()).strip("._")
    return cleaned[:180] if cleaned else fallback


def is_valid_image_magic_bytes(header: bytes, content_type: str) -> bool:
    """Validate leading file bytes match PNG, JPEG, or WebP signatures."""
    if content_type == "image/png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if content_type == "image/jpeg":
        return header.startswith(b"\xff\xd8\xff")
    if content_type == "image/webp":
        return len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    return False


@dataclass(frozen=True, slots=True)
class StoredObjectMetadata:
    """Metadata returned by an S3 HeadObject call."""

    content_length: int
    content_type: str | None
    etag: str | None


class StorageService:
    """Async wrapper over Backblaze B2 S3-compatible object operations."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client: S3Client | None = None

    def _get_client(self) -> "S3Client":
        if not self._settings.is_b2_configured:
            raise ServiceUnavailableError(
                "Object storage is not configured",
                code="STORAGE_NOT_CONFIGURED",
            )
        if self._client is None:
            self._client = boto3.client(
                "s3",
                endpoint_url=self._settings.B2_ENDPOINT_URL,
                region_name=self._settings.B2_REGION,
                aws_access_key_id=self._settings.B2_KEY_ID,
                aws_secret_access_key=self._settings.B2_APPLICATION_KEY,
                config=Config(signature_version="s3v4"),
            )
        return self._client

    def resolve_bucket(self, bucket_type: BucketType) -> str:
        """Map logical bucket type to the configured Backblaze B2 bucket name."""
        if bucket_type == "PRIVATE":
            return self._settings.B2_PRIVATE_BUCKET
        return self._settings.B2_PUBLIC_BUCKET

    async def create_presigned_put_url(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
        content_type: str,
        content_length: int,
        expires_in: int | None = None,
    ) -> str:
        """Generate a short-lived presigned PUT URL for direct browser upload."""
        client = self._get_client()
        bucket = self.resolve_bucket(bucket_type)
        ttl = expires_in or self._settings.B2_PRESIGNED_PUT_EXPIRE_SECONDS
        return await asyncio.to_thread(
            client.generate_presigned_url,
            "put_object",
            Params={
                "Bucket": bucket,
                "Key": storage_key,
                "ContentType": content_type,
                "ContentLength": content_length,
            },
            ExpiresIn=ttl,
        )

    async def create_presigned_get_url(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
        filename: str,
        content_type: str = "application/pdf",
        disposition: ContentDisposition = "attachment",
        expires_in: int | None = None,
    ) -> str:
        """Generate a short-lived presigned GET URL with inline or attachment disposition."""
        client = self._get_client()
        bucket = self.resolve_bucket(bucket_type)
        ttl = expires_in or self._settings.B2_PRESIGNED_GET_EXPIRE_SECONDS
        safe_name = sanitize_filename(filename)
        return await asyncio.to_thread(
            client.generate_presigned_url,
            "get_object",
            Params={
                "Bucket": bucket,
                "Key": storage_key,
                "ResponseContentType": content_type,
                "ResponseContentDisposition": f'{disposition}; filename="{safe_name}"',
            },
            ExpiresIn=ttl,
        )

    def get_public_object_url(self, storage_key: str) -> str | None:
        """Resolve a public URL for a verified object in the PUBLIC bucket."""
        clean_key = storage_key.lstrip("/")
        if self._settings.B2_PUBLIC_BASE_URL:
            base = self._settings.B2_PUBLIC_BASE_URL.rstrip("/")
            return f"{base}/{clean_key}"
        if not self._settings.is_b2_configured:
            return None
        client = self._get_client()
        bucket = self.resolve_bucket("PUBLIC")
        return client.generate_presigned_url(
            "get_object",
            Params={"Bucket": bucket, "Key": clean_key},
            ExpiresIn=3600,
        )

    async def head_object(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
    ) -> StoredObjectMetadata:
        """Fetch object size and metadata from B2, raising NotFoundError if absent."""
        client = self._get_client()
        bucket = self.resolve_bucket(bucket_type)
        try:
            response = await asyncio.to_thread(
                client.head_object,
                Bucket=bucket,
                Key=storage_key,
            )
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code", "")
            if error_code in {"404", "NoSuchKey", "NotFound"}:
                raise NotFoundError(
                    "Uploaded file was not found in object storage",
                    code="STORAGE_OBJECT_NOT_FOUND",
                ) from exc
            raise ServiceUnavailableError(
                "Failed to inspect object in storage",
                code="STORAGE_ERROR",
            ) from exc

        return StoredObjectMetadata(
            content_length=int(response.get("ContentLength", 0)),
            content_type=response.get("ContentType"),
            etag=response.get("ETag"),
        )

    async def get_object_bytes(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
        byte_range: str | None = None,
    ) -> bytes:
        """Download full object or a byte range (e.g. 'bytes=0-4') from B2."""
        client = self._get_client()
        bucket = self.resolve_bucket(bucket_type)
        kwargs: dict[str, str] = {"Bucket": bucket, "Key": storage_key}
        if byte_range is not None:
            kwargs["Range"] = byte_range

        def _fetch() -> bytes:
            resp = client.get_object(**kwargs)  # type: ignore[arg-type]
            body = resp["Body"]
            try:
                return body.read()
            finally:
                body.close()

        try:
            return await asyncio.to_thread(_fetch)
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code", "")
            if error_code in {"404", "NoSuchKey", "NotFound"}:
                raise NotFoundError(
                    "Uploaded file was not found in object storage",
                    code="STORAGE_OBJECT_NOT_FOUND",
                ) from exc
            raise ServiceUnavailableError(
                "Failed to read object from storage",
                code="STORAGE_ERROR",
            ) from exc

    async def delete_object(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
    ) -> None:
        """Delete an object from B2 (idempotent if already absent)."""
        client = self._get_client()
        bucket = self.resolve_bucket(bucket_type)
        try:
            await asyncio.to_thread(
                client.delete_object,
                Bucket=bucket,
                Key=storage_key,
            )
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code", "")
            if error_code in {"404", "NoSuchKey", "NotFound"}:
                return
            raise ServiceUnavailableError(
                "Failed to delete object from storage",
                code="STORAGE_ERROR",
            ) from exc


@lru_cache(maxsize=4)
def _cached_storage_service(
    endpoint_url: str | None,
    region: str,
    key_id: str | None,
    application_key: str | None,
    private_bucket: str,
    public_bucket: str,
    public_base_url: str | None,
    put_ttl: int,
    get_ttl: int,
) -> StorageService:
    settings = Settings(
        B2_ENDPOINT_URL=endpoint_url,
        B2_REGION=region,
        B2_KEY_ID=key_id,
        B2_APPLICATION_KEY=application_key,
        B2_PRIVATE_BUCKET=private_bucket,
        B2_PUBLIC_BUCKET=public_bucket,
        B2_PUBLIC_BASE_URL=public_base_url,
        B2_PRESIGNED_PUT_EXPIRE_SECONDS=put_ttl,
        B2_PRESIGNED_GET_EXPIRE_SECONDS=get_ttl,
    )
    return StorageService(settings)


def get_storage_service(request: Request) -> StorageService:
    """FastAPI dependency returning a cached StorageService bound to app settings."""
    settings: Settings = request.app.state.settings
    return _cached_storage_service(
        settings.B2_ENDPOINT_URL,
        settings.B2_REGION,
        settings.B2_KEY_ID,
        settings.B2_APPLICATION_KEY,
        settings.B2_PRIVATE_BUCKET,
        settings.B2_PUBLIC_BUCKET,
        settings.B2_PUBLIC_BASE_URL,
        settings.B2_PRESIGNED_PUT_EXPIRE_SECONDS,
        settings.B2_PRESIGNED_GET_EXPIRE_SECONDS,
    )


StorageDep = Annotated[StorageService, Depends(get_storage_service)]
