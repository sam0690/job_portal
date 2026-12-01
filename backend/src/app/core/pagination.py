from math import ceil

from fastapi import Query
from pydantic import BaseModel, Field


class PaginationParams(BaseModel):
    """Standard query parameters for paginated endpoints."""

    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)
    sort: str | None = Field(default=None)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


def get_pagination_params(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    sort: str | None = Query(default=None),
) -> PaginationParams:
    """FastAPI dependency extracting pagination parameters."""
    return PaginationParams(page=page, page_size=page_size, sort=sort)


class PageMeta(BaseModel):
    """Pagination metadata returned in list responses."""

    page: int
    page_size: int
    total_items: int
    total_pages: int
    has_next: bool
    has_prev: bool


class Page[T](BaseModel):
    """Standard paginated response envelope."""

    items: list[T]
    meta: PageMeta

    @classmethod
    def build(
        cls,
        items: list[T],
        *,
        total_items: int,
        params: PaginationParams,
    ) -> "Page[T]":
        total_pages = ceil(total_items / params.page_size) if total_items > 0 else 0
        return cls(
            items=items,
            meta=PageMeta(
                page=params.page,
                page_size=params.page_size,
                total_items=total_items,
                total_pages=total_pages,
                has_next=params.page < total_pages,
                has_prev=params.page > 1 and total_pages > 0,
            ),
        )
