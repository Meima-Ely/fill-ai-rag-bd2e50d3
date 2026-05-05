// FillAI v2 — Shared TypeScript types

export type UUID = string;
export type ISODate = string;

/* ---------- Identity & workspace ---------- */

export type Role = "owner" | "admin" | "editor" | "viewer";

export interface User {
  id: UUID;
  email: string;
  full_name?: string;
  avatar_url?: string;
  created_at: ISODate;
}

export interface Workspace {
  id: UUID;
  name: string;
  slug: string;
  locale: string;
  timezone: string;
  plan: "free" | "pro" | "enterprise";
  created_at: ISODate;
}

export interface WorkspaceMember {
  workspace_id: UUID;
  user_id: UUID;
  role: Role;
  joined_at: ISODate;
}

/* ---------- Documents ---------- */

export type DocumentStatus =
  | "uploaded"
  | "analyzing"
  | "ready"
  | "filling"
  | "awaiting_signature"
  | "signed"
  | "sent"
  | "archived"
  | "error";

export type FieldType =
  | "text"
  | "email"
  | "phone"
  | "date"
  | "number"
  | "currency"
  | "checkbox"
  | "signature"
  | "select";

export interface DocumentField {
  id: UUID;
  document_id: UUID;
  page: number;
  type: FieldType;
  label: string;
  value?: string | number | boolean;
  source?: "rag" | "user" | "default";
  confidence?: number;
  bbox?: { x: number; y: number; width: number; height: number };
  required: boolean;
}

export interface DocumentRecord {
  id: UUID;
  workspace_id: UUID;
  uploaded_by: UUID;
  name: string;
  file_path: string;
  pages: number;
  status: DocumentStatus;
  fields_total: number;
  fields_filled: number;
  fill_rate: number;
  created_at: ISODate;
  updated_at: ISODate;
}

/* ---------- RAG / Knowledge base ---------- */

export type RagScope = "company" | "personal";
export type RagCategory = "identity" | "address" | "professional" | "financial" | "legal" | "custom";

export interface RagSource {
  id: UUID;
  workspace_id: UUID;
  scope: RagScope;
  category: RagCategory;
  name: string;
  origin: "upload" | "url" | "connector" | "manual";
  status: "indexing" | "ready" | "error";
  chunks_count: number;
  created_at: ISODate;
}

export interface RagChunk {
  id: UUID;
  source_id: UUID;
  content: string;
  metadata: Record<string, unknown>;
  embedding?: number[];
}

export interface PersonalProfile {
  id: UUID;
  user_id: UUID;
  data: Record<string, string | number | boolean | null>;
  updated_at: ISODate;
}

/* ---------- Signatures ---------- */

export interface Signature {
  id: UUID;
  user_id: UUID;
  type: "draw" | "type" | "upload";
  data_url: string;
  created_at: ISODate;
}

export interface SignatureRequest {
  id: UUID;
  document_id: UUID;
  signer_email: string;
  signer_name: string;
  status: "pending" | "viewed" | "signed" | "declined" | "expired";
  sent_at?: ISODate;
  signed_at?: ISODate;
}

export interface SignatureToken {
  token: string;
  request_id: UUID;
  expires_at: ISODate;
  used: boolean;
}

/* ---------- Brand & email ---------- */

export interface BrandConfig {
  workspace_id: UUID;
  logo_url?: string;
  primary_color: string;
  secondary_color: string;
  font_family: string;
  email_signature_html?: string;
}

export interface EmailTemplate {
  id: UUID;
  workspace_id: UUID;
  name: string;
  subject: string;
  body_html: string;
  variables: string[];
}

/* ---------- Connectors ---------- */

export type ConnectorType = "gmail" | "drive" | "notion" | "word" | "whatsapp";

export interface Connector {
  id: UUID;
  workspace_id: UUID;
  type: ConnectorType;
  status: "connected" | "disconnected" | "error";
  account_label?: string;
  connected_at?: ISODate;
}

/* ---------- Audit ---------- */

export interface AuditLogEntry {
  id: UUID;
  workspace_id: UUID;
  actor_id: UUID;
  action: string;
  target_type: string;
  target_id: UUID;
  metadata?: Record<string, unknown>;
  created_at: ISODate;
}
