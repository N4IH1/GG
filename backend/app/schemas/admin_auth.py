from pydantic import BaseModel, Field


class AdminLoginRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class AdminLoginChallengeResponse(BaseModel):
    """Returned after user_id+password are correct but before a token is
    issued. The admin frontend must collect a TOTP code and call
    /admin-portal/login/verify-otp next.
    """

    status: str  # "totp_setup_required" | "totp_required"
    provisioning_uri: str | None = None
    qr_code_data_uri: str | None = None
    secret: str | None = None


class AdminVerifyOtpRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)
    otp_code: str = Field(min_length=6, max_length=6)


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    expires_in_minutes: int
