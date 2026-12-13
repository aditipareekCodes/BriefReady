from fastapi import Request, status
from fastapi.responses import JSONResponse


class BriefReadyError(Exception):
    """Base application exception."""

    def __init__(self, message: str, status_code: int = status.HTTP_400_BAD_REQUEST, code: str = "bad_request"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class BriefNotFoundError(BriefReadyError):
    def __init__(self, brief_id: str):
        super().__init__(
            message=f"Project brief '{brief_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="brief_not_found",
        )


class EntityNotFoundError(BriefReadyError):
    def __init__(self, entity_type: str, entity_id: str):
        super().__init__(
            message=f"{entity_type} '{entity_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="entity_not_found",
        )


class GeminiUnavailableError(BriefReadyError):
    def __init__(self, message: str = "GEMINI_API_KEY is not configured. Use Demo Mode or set GEMINI_API_KEY in backend/.env."):
        super().__init__(
            message=message,
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="gemini_unavailable",
        )


class GeminiAPIError(BriefReadyError):
    def __init__(self, message: str = "Google Gemini API request failed."):
        super().__init__(
            message=message,
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="gemini_api_error",
        )


class InvitationAuthError(BriefReadyError):
    def __init__(self, message: str, status_code: int = status.HTTP_401_UNAUTHORIZED, code: str = "invitation_unauthorized"):
        super().__init__(
            message=message,
            status_code=status_code,
            code=code,
        )


class RateLimitError(BriefReadyError):
    def __init__(self, message: str = "Too many requests. Please wait a moment and try again.", code: str = "rate_limit_exceeded"):
        super().__init__(
            message=message,
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code=code,
        )


class AuthenticationError(BriefReadyError):
    def __init__(self, message: str = "Authentication required. Please sign in.", code: str = "authentication_required"):
        super().__init__(
            message=message,
            status_code=status.HTTP_401_UNAUTHORIZED,
            code=code,
        )


class AuthorizationError(BriefReadyError):
    def __init__(self, message: str = "You do not have permission to access this resource.", code: str = "forbidden"):
        super().__init__(
            message=message,
            status_code=status.HTTP_403_FORBIDDEN,
            code=code,
        )


class ConflictError(BriefReadyError):
    def __init__(self, message: str = "Resource conflict.", code: str = "conflict"):
        super().__init__(
            message=message,
            status_code=status.HTTP_409_CONFLICT,
            code=code,
        )


async def briefready_exception_handler(_request: Request, exc: BriefReadyError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": exc.code,
            "detail": exc.message,
        },
    )
