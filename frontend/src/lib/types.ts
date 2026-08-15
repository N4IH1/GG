export interface LoginResponse {
  access_token: string;
  token_type: string;
  user_id: string;
  is_pro: boolean;
  is_admin: boolean;
  subscription_ends_at: string | null;
}

export interface CurrentUser {
  id: string;
  user_id: string;
  is_pro: boolean;
  is_admin: boolean;
  is_banned: boolean;
  subscription_ends_at: string | null;
}

export interface AdminStats {
  total_users: number;
  active_pro_users: number;
  banned_devices_count: number;
  estimated_revenue_iqd: number;
}

export interface AdminUser {
  id: string;
  user_id: string;
  display_name: string | null;
  is_pro: boolean;
  is_admin: boolean;
  is_banned: boolean;
  locked_device_fingerprint: string | null;
  created_at: string;
  last_login_at: string | null;
}

export interface CreateClientRequest {
  user_id: string;
  display_name?: string;
  password?: string;
  activate_pro: boolean;
  subscription_days: number;
  price_iqd: number;
}

export interface CreateClientResponse {
  user_id: string;
  password: string;
  is_pro: boolean;
  subscription_ends_at: string | null;
}

export type TaskStatus = "pending" | "processing" | "completed" | "failed";

export interface ProcessingTask {
  id: string;
  status: TaskStatus;
  progress_percent: number;
  target_fps: number;
  target_width: number;
  target_height: number;
  target_bitrate_kbps: number;
  codec: string;
  duration_seconds: number | null;
  error_message: string | null;
  original_filename: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  output_purged_at: string | null;
}

export interface UploadResponse {
  task_id: string;
  status: TaskStatus;
}

export interface TikTokConnectionStatus {
  connected: boolean;
  creator_username: string | null;
  configured: boolean;
}

export interface TikTokAuthorizeResponse {
  authorize_url: string;
}

export interface TikTokCreatorInfo {
  creator_username: string | null;
  creator_nickname: string | null;
  creator_avatar_url: string | null;
  privacy_level_options: string[];
  max_video_post_duration_sec: number | null;
  comment_disabled: boolean;
  duet_disabled: boolean;
  stitch_disabled: boolean;
}

export interface TikTokPublishResponse {
  publish_id: string;
}

export interface TikTokPublishStatus {
  status: string;
  fail_reason: string | null;
}

export interface TelegramStatus {
  configured: boolean;
  bot_username: string | null;
}

export interface TelegramSendResponse {
  success: boolean;
  message_id: string | null;
}
