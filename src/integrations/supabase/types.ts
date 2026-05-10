export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          created_at: string
          id: string
          ip_hash: string | null
          metadata: Json
          resource_id: string | null
          resource_type: string | null
          success: boolean
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          metadata?: Json
          resource_id?: string | null
          resource_type?: string | null
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          metadata?: Json
          resource_id?: string | null
          resource_type?: string | null
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      document_fields: {
        Row: {
          acro_field_name: string | null
          bbox: Json | null
          confidence: number | null
          created_at: string
          document_id: string
          field_name: string
          field_type: Database["public"]["Enums"]["field_type"]
          id: string
          page_number: number
          required: boolean
          source: string | null
          updated_at: string
          user_id: string
          value: string | null
        }
        Insert: {
          acro_field_name?: string | null
          bbox?: Json | null
          confidence?: number | null
          created_at?: string
          document_id: string
          field_name: string
          field_type?: Database["public"]["Enums"]["field_type"]
          id?: string
          page_number?: number
          required?: boolean
          source?: string | null
          updated_at?: string
          user_id: string
          value?: string | null
        }
        Update: {
          acro_field_name?: string | null
          bbox?: Json | null
          confidence?: number | null
          created_at?: string
          document_id?: string
          field_name?: string
          field_type?: Database["public"]["Enums"]["field_type"]
          id?: string
          page_number?: number
          required?: boolean
          source?: string | null
          updated_at?: string
          user_id?: string
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_fields_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      document_usage: {
        Row: {
          count: number
          id: string
          period_month: string
          user_id: string
        }
        Insert: {
          count?: number
          id?: string
          period_month: string
          user_id: string
        }
        Update: {
          count?: number
          id?: string
          period_month?: string
          user_id?: string
        }
        Relationships: []
      }
      documents: {
        Row: {
          created_at: string
          error_message: string | null
          fields_filled: number
          fields_total: number
          file_path: string
          id: string
          idempotency_key: string | null
          mime_type: string
          name: string
          pages: number | null
          size_bytes: number
          status: Database["public"]["Enums"]["document_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          fields_filled?: number
          fields_total?: number
          file_path: string
          id?: string
          idempotency_key?: string | null
          mime_type: string
          name: string
          pages?: number | null
          size_bytes: number
          status?: Database["public"]["Enums"]["document_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          fields_filled?: number
          fields_total?: number
          file_path?: string
          id?: string
          idempotency_key?: string | null
          mime_type?: string
          name?: string
          pages?: number | null
          size_bytes?: number
          status?: Database["public"]["Enums"]["document_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      invitations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          last_sent_at: string
          role: Database["public"]["Enums"]["workspace_role"]
          status: Database["public"]["Enums"]["invitation_status"]
          token: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          last_sent_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          last_sent_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_tokens: {
        Row: {
          created_at: string
          id: string
          label: string
          last_used_at: string | null
          revoked_at: string | null
          token_hash: string
          token_prefix: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          label?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash: string
          token_prefix: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash?: string
          token_prefix?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      rag_chunks: {
        Row: {
          chunk_index: number
          content: string
          created_at: string
          id: string
          metadata: Json
          source_id: string
          user_id: string
        }
        Insert: {
          chunk_index?: number
          content: string
          created_at?: string
          id?: string
          metadata?: Json
          source_id: string
          user_id: string
        }
        Update: {
          chunk_index?: number
          content?: string
          created_at?: string
          id?: string
          metadata?: Json
          source_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rag_chunks_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "rag_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      rag_sources: {
        Row: {
          chunks_count: number
          created_at: string
          error_message: string | null
          file_path: string | null
          id: string
          name: string
          size_bytes: number
          source_type: Database["public"]["Enums"]["rag_source_type"]
          status: Database["public"]["Enums"]["rag_source_status"]
          tags: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          chunks_count?: number
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          id?: string
          name: string
          size_bytes?: number
          source_type: Database["public"]["Enums"]["rag_source_type"]
          status?: Database["public"]["Enums"]["rag_source_status"]
          tags?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          chunks_count?: number
          created_at?: string
          error_message?: string | null
          file_path?: string | null
          id?: string
          name?: string
          size_bytes?: number
          source_type?: Database["public"]["Enums"]["rag_source_type"]
          status?: Database["public"]["Enums"]["rag_source_status"]
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rate_limit_counters: {
        Row: {
          bucket: string
          count: number
          id: string
          user_id: string
          window_start: string
        }
        Insert: {
          bucket: string
          count?: number
          id?: string
          user_id: string
          window_start: string
        }
        Update: {
          bucket?: string
          count?: number
          id?: string
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      signature_requests: {
        Row: {
          created_at: string
          document_id: string
          expires_at: string
          id: string
          ip_address: string | null
          last_sent_at: string
          message: string | null
          owner_id: string
          signature_data: string | null
          signed_at: string | null
          signed_field_values: Json | null
          signed_pdf_path: string | null
          signer_email: string
          signer_name: string
          status: Database["public"]["Enums"]["signature_status"]
          token: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          document_id: string
          expires_at?: string
          id?: string
          ip_address?: string | null
          last_sent_at?: string
          message?: string | null
          owner_id: string
          signature_data?: string | null
          signed_at?: string | null
          signed_field_values?: Json | null
          signed_pdf_path?: string | null
          signer_email: string
          signer_name: string
          status?: Database["public"]["Enums"]["signature_status"]
          token: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          document_id?: string
          expires_at?: string
          id?: string
          ip_address?: string | null
          last_sent_at?: string
          message?: string | null
          owner_id?: string
          signature_data?: string | null
          signed_at?: string | null
          signed_field_values?: Json | null
          signed_pdf_path?: string | null
          signer_email?: string
          signer_name?: string
          status?: Database["public"]["Enums"]["signature_status"]
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "signature_requests_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          environment: string
          id: string
          price_id: string | null
          product_id: string | null
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          environment?: string
          id?: string
          price_id?: string | null
          product_id?: string | null
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          environment?: string
          id?: string
          price_id?: string | null
          product_id?: string | null
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          address: string | null
          city: string | null
          company: string | null
          company_address: string | null
          company_email: string | null
          company_legal_rep: string | null
          company_phone: string | null
          company_website: string | null
          country: string | null
          created_at: string
          custom_fields: Json
          email: string | null
          field_updated_at: Json
          first_name: string | null
          iban: string | null
          job_title: string | null
          last_name: string | null
          phone: string | null
          postal_code: string | null
          siret: string | null
          tva_number: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          company?: string | null
          company_address?: string | null
          company_email?: string | null
          company_legal_rep?: string | null
          company_phone?: string | null
          company_website?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          email?: string | null
          field_updated_at?: Json
          first_name?: string | null
          iban?: string | null
          job_title?: string | null
          last_name?: string | null
          phone?: string | null
          postal_code?: string | null
          siret?: string | null
          tva_number?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          city?: string | null
          company?: string | null
          company_address?: string | null
          company_email?: string | null
          company_legal_rep?: string | null
          company_phone?: string | null
          company_website?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          email?: string | null
          field_updated_at?: Json
          first_name?: string | null
          iban?: string | null
          job_title?: string | null
          last_name?: string | null
          phone?: string | null
          postal_code?: string | null
          siret?: string | null
          tva_number?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_signatures: {
        Row: {
          created_at: string
          data_url: string
          id: string
          is_default: boolean
          kind: string
          user_id: string
        }
        Insert: {
          created_at?: string
          data_url: string
          id?: string
          is_default?: boolean
          kind?: string
          user_id: string
        }
        Update: {
          created_at?: string
          data_url?: string
          id?: string
          is_default?: boolean
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      workspace_connectors: {
        Row: {
          config: Json
          created_at: string
          created_by: string
          error_count: number
          id: string
          last_error: string | null
          last_sync_at: string | null
          provider: Database["public"]["Enums"]["connector_provider"]
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          config?: Json
          created_at?: string
          created_by: string
          error_count?: number
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          provider: Database["public"]["Enums"]["connector_provider"]
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          config?: Json
          created_at?: string
          created_by?: string
          error_count?: number
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          provider?: Database["public"]["Enums"]["connector_provider"]
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_connectors_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          id: string
          joined_at: string
          last_active_at: string
          role: Database["public"]["Enums"]["workspace_role"]
          user_id: string
          workspace_id: string
        }
        Insert: {
          id?: string
          joined_at?: string
          last_active_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          user_id: string
          workspace_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          last_active_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          api_key: string
          brand_config: Json
          created_at: string
          email_config: Json
          id: string
          logo_url: string | null
          name: string | null
          plan: string
          updated_at: string
          user_id: string
        }
        Insert: {
          api_key?: string
          brand_config?: Json
          created_at?: string
          email_config?: Json
          id?: string
          logo_url?: string | null
          name?: string | null
          plan?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          api_key?: string
          brand_config?: Json
          created_at?: string
          email_config?: Json
          id?: string
          logo_url?: string | null
          name?: string | null
          plan?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_document_quota: {
        Args: { _env: string; _user_id: string }
        Returns: Json
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      get_user_plan: {
        Args: { _env: string; _user_id: string }
        Returns: string
      }
      has_active_subscription: {
        Args: { _env: string; _user_id: string }
        Returns: boolean
      }
      has_workspace_role: {
        Args: {
          _roles: Database["public"]["Enums"]["workspace_role"][]
          _user_id: string
          _workspace_id: string
        }
        Returns: boolean
      }
      increment_document_usage: { Args: { _user_id: string }; Returns: number }
      increment_rate_limit: {
        Args: { _bucket: string; _user_id: string; _window_start: string }
        Returns: number
      }
      is_workspace_member: {
        Args: { _user_id: string; _workspace_id: string }
        Returns: boolean
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
    }
    Enums: {
      connector_provider:
        | "gmail"
        | "google_drive"
        | "google_docs"
        | "notion"
        | "slack"
        | "airtable"
      document_status:
        | "uploaded"
        | "analyzing"
        | "ready"
        | "filling"
        | "awaiting_signature"
        | "signed"
        | "sent"
        | "archived"
        | "error"
      field_type:
        | "text"
        | "email"
        | "phone"
        | "date"
        | "number"
        | "currency"
        | "checkbox"
        | "signature"
        | "select"
      invitation_status: "pending" | "accepted" | "revoked" | "expired"
      rag_source_status: "indexing" | "ready" | "error"
      rag_source_type: "pdf" | "docx" | "xlsx" | "txt" | "json" | "csv"
      signature_status: "pending" | "viewed" | "signed" | "declined" | "expired"
      workspace_role: "owner" | "admin" | "editor" | "viewer"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      connector_provider: [
        "gmail",
        "google_drive",
        "google_docs",
        "notion",
        "slack",
        "airtable",
      ],
      document_status: [
        "uploaded",
        "analyzing",
        "ready",
        "filling",
        "awaiting_signature",
        "signed",
        "sent",
        "archived",
        "error",
      ],
      field_type: [
        "text",
        "email",
        "phone",
        "date",
        "number",
        "currency",
        "checkbox",
        "signature",
        "select",
      ],
      invitation_status: ["pending", "accepted", "revoked", "expired"],
      rag_source_status: ["indexing", "ready", "error"],
      rag_source_type: ["pdf", "docx", "xlsx", "txt", "json", "csv"],
      signature_status: ["pending", "viewed", "signed", "declined", "expired"],
      workspace_role: ["owner", "admin", "editor", "viewer"],
    },
  },
} as const
