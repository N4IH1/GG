export interface AdminLoginChallengeResponse {
  status: "totp_setup_required" | "totp_required";
  provisioning_uri?: string | null;
  qr_code_data_uri?: string | null;
  secret?: string | null;
}

export interface AdminLoginResponse {
  access_token: string;
  token_type: string;
  user_id: string;
  expires_in_minutes: number;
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
  subscription_ends_at: string | null;
}

export interface RenewSubscriptionRequest {
  subscription_days: number;
  price_iqd: number;
  extend_from_now: boolean;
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
