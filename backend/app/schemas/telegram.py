from pydantic import BaseModel, Field


class TelegramStatus(BaseModel):
    configured: bool  # whether the server has TELEGRAM_BOT_TOKEN set at all
    bot_username: str | None = None


class TelegramSendRequest(BaseModel):
    telegram_username: str = Field(min_length=1, max_length=64)


class TelegramSendResponse(BaseModel):
    success: bool
    message_id: str | None = None
