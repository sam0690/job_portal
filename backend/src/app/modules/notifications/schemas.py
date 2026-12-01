from pydantic import BaseModel, EmailStr


class EmailMessagePayload(BaseModel):
    """Validated email payload dispatched via ARQ worker."""

    to_email: EmailStr
    subject: str
    html_body: str
    text_body: str
