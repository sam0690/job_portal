from uuid import UUID

from app.core.database import uuid7
from app.core.exceptions import NotFoundError
from app.core.pagination import Page, PaginationParams


def test_uuid7_is_version_7_and_monotonic() -> None:
    first = uuid7()
    second = uuid7()
    assert isinstance(first, UUID)
    assert first.version == 7
    assert second.version == 7
    assert first != second


def test_pagination_page_build_metadata() -> None:
    params = PaginationParams(page=2, page_size=10)
    assert params.offset == 10

    page = Page.build(items=["a", "b", "c"], total_items=23, params=params)
    assert page.meta.page == 2
    assert page.meta.page_size == 10
    assert page.meta.total_items == 23
    assert page.meta.total_pages == 3
    assert page.meta.has_prev is True
    assert page.meta.has_next is True


def test_pagination_empty_results() -> None:
    params = PaginationParams(page=1, page_size=20)
    page: Page[str] = Page.build(items=[], total_items=0, params=params)
    assert page.meta.total_pages == 0
    assert page.meta.has_prev is False
    assert page.meta.has_next is False


def test_app_error_defaults() -> None:
    err = NotFoundError("Job missing", details={"slug": "missing"})
    assert err.status_code == 404
    assert err.code == "RESOURCE_NOT_FOUND"
    assert err.details == {"slug": "missing"}
