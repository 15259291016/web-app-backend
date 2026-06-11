export type AuthTokens = {
  access_token: string;
  refresh_token: string;
  token_type: string;
};

export type User = {
  id: number;
  username: string;
  role: string;
  is_active: boolean;
  created_at: string;
};

export type StoredFile = {
  id: number;
  original_name: string;
  object_key: string;
  storage_backend: string;
  bucket_name: string;
  content_type: string;
  size: number;
  created_at: string;
};

export type Job = {
  id: number;
  title: string;
  status: string;
  progress: number;
  detail: string;
  queue_name: string;
  result_payload: string;
  created_at: string;
  updated_at: string;
};

export type JobEvent = {
  job_id: number;
  owner_id?: number;
  status: string;
  progress: number;
  detail: string;
  updated_at: string;
};

export type VisualizationPayload = {
  scene_mode?: string;
  accent?: string;
  dataset?: number[];
  summary?: {
    count: number;
    max: number;
    avg: number;
  };
  bars?: Array<{
    id: number;
    value: number;
    height: number;
    x: number;
    z: number;
  }>;
  scatter?: Array<{
    id: number;
    value: number;
    size: number;
    x: number;
    y: number;
    z: number;
  }>;
  wave?: Array<{
    id: number;
    value: number;
    x: number;
    y: number;
    z: number;
  }>;
};
