from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.modules.courses.schemas import CourseCreateRequest
from app.modules.enrollments.service import calculate_progress_percent


def test_course_create_pricing_invariants() -> None:
    """Free courses require 0.00 price; paid courses require positive price."""
    free_course = CourseCreateRequest(
        title="Python Fundamentals",
        instructor_name="Aarav Shrestha",
        is_free=True,
        price_npr=Decimal("0.00"),
    )
    assert free_course.is_free is True

    paid_course = CourseCreateRequest(
        title="FastAPI Production Systems",
        instructor_name="Aarav Shrestha",
        is_free=False,
        price_npr=Decimal("1999.00"),
    )
    assert paid_course.price_npr == Decimal("1999.00")

    with pytest.raises(ValidationError):
        CourseCreateRequest(
            title="Invalid Free Course",
            instructor_name="Aarav Shrestha",
            is_free=True,
            price_npr=Decimal("500.00"),
        )

    with pytest.raises(ValidationError):
        CourseCreateRequest(
            title="Invalid Paid Course",
            instructor_name="Aarav Shrestha",
            is_free=False,
            price_npr=Decimal("0.00"),
        )


def test_calculate_progress_percent() -> None:
    """Progress calculation handles zero lessons, partial completion, and bounds."""
    assert calculate_progress_percent(0, 0) == 0
    assert calculate_progress_percent(1, 0) == 0
    assert calculate_progress_percent(0, 4) == 0
    assert calculate_progress_percent(1, 4) == 25
    assert calculate_progress_percent(2, 3) == 67
    assert calculate_progress_percent(4, 4) == 100
    assert calculate_progress_percent(6, 4) == 100
