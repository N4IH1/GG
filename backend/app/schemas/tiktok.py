from pydantic import BaseModel, Field


class TikTokConnectionStatus(BaseModel):
    connected: bool
    creator_username: str | None = None
    configured: bool  # whether the server has TikTok app credentials set at all


class TikTokAuthorizeResponse(BaseModel):
    authorize_url: str


class TikTokCreatorInfo(BaseModel):
    """Mirrors TikTok's /creator_info/query/ response. Must be re-fetched
    and shown to the user immediately before every publish per TikTok's
    Content Posting API guidelines — nothing here may be cached/hardcoded.
    """

    creator_username: str | None = None
    creator_nickname: str | None = None
    creator_avatar_url: str | None = None
    privacy_level_options: list[str] = Field(default_factory=list)
    max_video_post_duration_sec: int | None = None
    comment_disabled: bool = False
    duet_disabled: bool = False
    stitch_disabled: bool = False


class TikTokPublishRequest(BaseModel):
    title: str = Field(default="", max_length=150)
    privacy_level: str = Field(min_length=1, max_length=64)

    # Interaction controls — the user must be able to choose these; they
    # are only force-disabled when TikTok itself reports them as disabled
    # for that creator (comment_disabled/duet_disabled/stitch_disabled).
    disable_comment: bool = False
    disable_duet: bool = False
    disable_stitch: bool = False

    # Commercial content disclosure (required by TikTok's Music/Branded
    # Content policy) — both default False, i.e. "not commercial content".
    is_your_brand: bool = False
    is_branded_content: bool = False

    # The user must explicitly tick a consent checkbox acknowledging
    # TikTok's Music Usage Confirmation before we're allowed to publish.
    music_usage_confirmed: bool = False


class TikTokPublishResponse(BaseModel):
    publish_id: str


class TikTokPublishStatus(BaseModel):
    status: str
    fail_reason: str | None = None
