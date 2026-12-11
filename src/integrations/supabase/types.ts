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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      alert_rules: {
        Row: {
          active: boolean
          check_attempts: number
          check_garmin: string | null
          check_lease_until: string | null
          created_at: string
          id: string
          last_check_error: string | null
          last_check_error_at: string | null
          metric: string
          next_check_at: string | null
          settings: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          check_attempts?: number
          check_garmin?: string | null
          check_lease_until?: string | null
          created_at?: string
          id?: string
          last_check_error?: string | null
          last_check_error_at?: string | null
          metric: string
          next_check_at?: string | null
          settings: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          active?: boolean
          check_attempts?: number
          check_garmin?: string | null
          check_lease_until?: string | null
          created_at?: string
          id?: string
          last_check_error?: string | null
          last_check_error_at?: string | null
          metric?: string
          next_check_at?: string | null
          settings?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      alerts: {
        Row: {
          created_at: string
          id: string
          read: boolean
          result: NonNullable<Json>
          rule_id: string
          trigger: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          read?: boolean
          result: NonNullable<Json>
          rule_id: string
          trigger?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          read?: boolean
          result?: NonNullable<Json>
          rule_id?: string
          trigger?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alerts_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "alert_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      app_trials: {
        Row: {
          ends_at: string
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ends_at?: string
          started_at?: string
          user_id?: string
        }
        Update: {
          ends_at?: string
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_user_connections: {
        Row: {
          connection_key_ciphertext: string
          connector_id: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_key_ciphertext: string
          connector_id: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connection_key_ciphertext?: string
          connector_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      chat_ai_access: {
        Row: {
          denial: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          denial: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          denial?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      connection_folders: {
        Row: {
          connection_id: string
          created_at: string
          folder_id: string
          id: string
          name: string
          path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          created_at?: string
          folder_id: string
          id?: string
          name: string
          path: string
          user_id?: string
        }
        Update: {
          connection_id?: string
          created_at?: string
          folder_id?: string
          id?: string
          name?: string
          path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "connection_folders_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "connections"
            referencedColumns: ["id"]
          },
        ]
      }
      connections: {
        Row: {
          account_email: string | null
          account_name: string | null
          attention_message: string | null
          connected_at: string | null
          created_at: string
          document_count: number
          id: string
          last_synced_at: string | null
          needs_reauth: boolean
          notion_cursor: Json | null
          notion_oauth_nonce: string | null
          oauth_nonce: string | null
          provider: string
          source: string
          status: Database["public"]["Enums"]["connection_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_email?: string | null
          account_name?: string | null
          attention_message?: string | null
          connected_at?: string | null
          created_at?: string
          document_count?: number
          id?: string
          last_synced_at?: string | null
          needs_reauth?: boolean
          notion_cursor?: Json | null
          notion_oauth_nonce?: string | null
          oauth_nonce?: string | null
          provider: string
          source?: string
          status?: Database["public"]["Enums"]["connection_status"]
          user_id?: string
        }
        Update: {
          account_email?: string | null
          account_name?: string | null
          attention_message?: string | null
          connected_at?: string | null
          created_at?: string
          document_count?: number
          id?: string
          last_synced_at?: string | null
          needs_reauth?: boolean
          notion_cursor?: Json | null
          notion_oauth_nonce?: string | null
          oauth_nonce?: string | null
          provider?: string
          source?: string
          status?: Database["public"]["Enums"]["connection_status"]
          user_id?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          created_at: string
          goal_week: string | null
          id: string
          is_sample: boolean
          kind: string
          rule_id: string | null
          title: string
          unread: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          goal_week?: string | null
          id?: string
          is_sample?: boolean
          kind?: string
          rule_id?: string | null
          title: string
          unread?: boolean
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          goal_week?: string | null
          id?: string
          is_sample?: boolean
          kind?: string
          rule_id?: string | null
          title?: string
          unread?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "alert_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      document_chunks: {
        Row: {
          chunk_index: number
          content: string
          document_id: string
          id: string
          overlap: number
          search_vector: unknown
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          document_id: string
          id?: string
          overlap?: number
          search_vector: unknown
          user_id: string
        }
        Update: {
          chunk_index?: number
          content?: string
          document_id?: string
          id?: string
          overlap?: number
          search_vector?: unknown
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          activity: Json | null
          content: string
          content_hash: string | null
          created_at: string
          event: Json | null
          excluded: boolean
          external_id: string
          external_url: string
          folder_path: string | null
          id: string
          inaccessible: boolean
          is_sample: boolean
          original_name: string | null
          search_vector: unknown
          seen_sync_id: string | null
          source: Database["public"]["Enums"]["document_source"]
          source_modified_at: string | null
          source_version: string | null
          status: Database["public"]["Enums"]["document_status"]
          status_reason: string | null
          summary: string
          tags: string[]
          title: string
          type: Database["public"]["Enums"]["document_type"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity?: Json | null
          content?: string
          content_hash?: string | null
          created_at?: string
          event?: Json | null
          excluded?: boolean
          external_id: string
          external_url: string
          folder_path?: string | null
          id?: string
          inaccessible?: boolean
          is_sample?: boolean
          original_name?: string | null
          search_vector?: never
          seen_sync_id?: string | null
          source: Database["public"]["Enums"]["document_source"]
          source_modified_at?: string | null
          source_version?: string | null
          status?: Database["public"]["Enums"]["document_status"]
          status_reason?: string | null
          summary?: string
          tags?: string[]
          title: string
          type: Database["public"]["Enums"]["document_type"]
          updated_at?: string
          user_id?: string
        }
        Update: {
          activity?: Json | null
          content?: string
          content_hash?: string | null
          created_at?: string
          event?: Json | null
          excluded?: boolean
          external_id?: string
          external_url?: string
          folder_path?: string | null
          id?: string
          inaccessible?: boolean
          is_sample?: boolean
          original_name?: string | null
          search_vector?: never
          seen_sync_id?: string | null
          source?: Database["public"]["Enums"]["document_source"]
          source_modified_at?: string | null
          source_version?: string | null
          status?: Database["public"]["Enums"]["document_status"]
          status_reason?: string | null
          summary?: string
          tags?: string[]
          title?: string
          type?: Database["public"]["Enums"]["document_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      garmin_credentials: {
        Row: {
          access_token_ciphertext: string | null
          access_token_expires_at: string | null
          api_key_ciphertext: string
          created_at: string
          key_expires_at: string | null
          key_last4: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_ciphertext?: string | null
          access_token_expires_at?: string | null
          api_key_ciphertext: string
          created_at?: string
          key_expires_at?: string | null
          key_last4: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token_ciphertext?: string | null
          access_token_expires_at?: string | null
          api_key_ciphertext?: string
          created_at?: string
          key_expires_at?: string | null
          key_last4?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      garmin_daily: {
        Row: {
          awake_seconds: number | null
          bed_local: string | null
          created_at: string
          day: string
          deep_seconds: number | null
          hrv_last_night: number | null
          hrv_status: string | null
          hrv_weekly: number | null
          intensity_moderate: number | null
          intensity_vigorous: number | null
          light_seconds: number | null
          max_hr: number | null
          min_hr: number | null
          rem_seconds: number | null
          resting_hr: number | null
          sleep_seconds: number | null
          step_distance: number | null
          step_goal: number | null
          steps: number | null
          stress_avg: number | null
          updated_at: string
          user_id: string
          vo2max: number | null
          vo2max_cycling: number | null
          wake_local: string | null
        }
        ComputedFields: never
        Insert: {
          awake_seconds?: number | null
          bed_local?: string | null
          created_at?: string
          day: string
          deep_seconds?: number | null
          hrv_last_night?: number | null
          hrv_status?: string | null
          hrv_weekly?: number | null
          intensity_moderate?: number | null
          intensity_vigorous?: number | null
          light_seconds?: number | null
          max_hr?: number | null
          min_hr?: number | null
          rem_seconds?: number | null
          resting_hr?: number | null
          sleep_seconds?: number | null
          step_distance?: number | null
          step_goal?: number | null
          steps?: number | null
          stress_avg?: number | null
          updated_at?: string
          user_id?: string
          vo2max?: number | null
          vo2max_cycling?: number | null
          wake_local?: string | null
        }
        Update: {
          awake_seconds?: number | null
          bed_local?: string | null
          created_at?: string
          day?: string
          deep_seconds?: number | null
          hrv_last_night?: number | null
          hrv_status?: string | null
          hrv_weekly?: number | null
          intensity_moderate?: number | null
          intensity_vigorous?: number | null
          light_seconds?: number | null
          max_hr?: number | null
          min_hr?: number | null
          rem_seconds?: number | null
          resting_hr?: number | null
          sleep_seconds?: number | null
          step_distance?: number | null
          step_goal?: number | null
          steps?: number | null
          stress_avg?: number | null
          updated_at?: string
          user_id?: string
          vo2max?: number | null
          vo2max_cycling?: number | null
          wake_local?: string | null
        }
        Relationships: []
      }
      geocode_cache: {
        Row: {
          cell: string
          country: string | null
          county: string | null
          fetched_at: string
          municipality: string | null
          province: string | null
        }
        ComputedFields: never
        Insert: {
          cell: string
          country?: string | null
          county?: string | null
          fetched_at?: string
          municipality?: string | null
          province?: string | null
        }
        Update: {
          cell?: string
          country?: string | null
          county?: string | null
          fetched_at?: string
          municipality?: string | null
          province?: string | null
        }
        Relationships: []
      }
      geocode_throttle: {
        Row: {
          id: boolean
          next_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          next_at?: string
        }
        Update: {
          id?: boolean
          next_at?: string
        }
        Relationships: []
      }
      goal_runs: {
        Row: {
          id: string
          kind: string
          ran_at: string
          result: NonNullable<Json>
          trigger: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          kind: string
          ran_at?: string
          result: NonNullable<Json>
          trigger?: string
          user_id?: string
        }
        Update: {
          id?: string
          kind?: string
          ran_at?: string
          result?: NonNullable<Json>
          trigger?: string
          user_id?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
          active: boolean
          auto_ran_on: string | null
          created_at: string
          kind: string
          settings: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          auto_ran_on?: string | null
          created_at?: string
          kind: string
          settings?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          active?: boolean
          auto_ran_on?: string | null
          created_at?: string
          kind?: string
          settings?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      invite_code_attempts: {
        Row: {
          attempted_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          user_id?: string
        }
        Update: {
          attempted_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      invite_code_uses: {
        Row: {
          id: string
          invite_code_id: string
          used_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          invite_code_id: string
          used_at?: string
          user_id?: string
        }
        Update: {
          id?: string
          invite_code_id?: string
          used_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_code_uses_invite_code_id_fkey"
            columns: ["invite_code_id"]
            isOneToOne: false
            referencedRelation: "invite_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_codes: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          user_id: string
          uses: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          user_id?: string
          uses?: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          user_id?: string
          uses?: number
        }
        Relationships: []
      }
      messages: {
        Row: {
          answer_metadata: NonNullable<Json>
          citations: NonNullable<Json>
          content: string
          conversation_id: string
          created_at: string
          id: string
          is_sample: boolean
          role: Database["public"]["Enums"]["message_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer_metadata?: NonNullable<Json>
          citations?: NonNullable<Json>
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          is_sample?: boolean
          role: Database["public"]["Enums"]["message_role"]
          user_id?: string
        }
        Update: {
          answer_metadata?: NonNullable<Json>
          citations?: NonNullable<Json>
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          is_sample?: boolean
          role?: Database["public"]["Enums"]["message_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment: string
          id?: string
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sync_runs: {
        Row: {
          connection_id: string
          error_message: string | null
          finished_at: string | null
          id: string
          inaccessible_documents: number
          is_sample: boolean
          lease_until: string | null
          new_documents: number
          progress: NonNullable<Json>
          started_at: string
          status: Database["public"]["Enums"]["sync_status"]
          trigger: string
          updated_documents: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          inaccessible_documents?: number
          is_sample?: boolean
          lease_until?: string | null
          new_documents?: number
          progress?: NonNullable<Json>
          started_at?: string
          status?: Database["public"]["Enums"]["sync_status"]
          trigger?: string
          updated_documents?: number
          user_id?: string
        }
        Update: {
          connection_id?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          inaccessible_documents?: number
          is_sample?: boolean
          lease_until?: string | null
          new_documents?: number
          progress?: NonNullable<Json>
          started_at?: string
          status?: Database["public"]["Enums"]["sync_status"]
          trigger?: string
          updated_documents?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_runs_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "connections"
            referencedColumns: ["id"]
          },
        ]
      }
      test_account_resets: {
        Row: {
          admin_id: string
          final_state: string
          id: string
          reset_at: string
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          final_state: string
          id?: string
          reset_at?: string
          target_user_id: string
        }
        Update: {
          admin_id?: string
          final_state?: string
          id?: string
          reset_at?: string
          target_user_id?: string
        }
        Relationships: []
      }
      test_accounts: {
        Row: {
          marked_at: string
          marked_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          marked_at?: string
          marked_by: string
          user_id: string
        }
        Update: {
          marked_at?: string
          marked_by?: string
          user_id?: string
        }
        Relationships: []
      }
      user_approvals: {
        Row: {
          approved_at: string | null
          decided_at: string | null
          registered_at: string
          status: Database["public"]["Enums"]["approval_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          decided_at?: string | null
          registered_at?: string
          status?: Database["public"]["Enums"]["approval_status"]
          user_id?: string
        }
        Update: {
          approved_at?: string | null
          decided_at?: string | null
          registered_at?: string
          status?: Database["public"]["Enums"]["approval_status"]
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activity_stats: {
        Args: {
          p_from: string
          p_group: string
          p_limit: number
          p_order: string
          p_to: string
          p_types: string[]
          p_zone: string
        }
        Returns: Json
      }
      apply_pending_approval: {
        Args: {
          decision: Database["public"]["Enums"]["approval_status"]
          decision_time: string
          target_user: string
        }
        Returns: undefined
      }
      chunk_text: {
        Args: {
          body: string
          hard?: number
          overlap_size?: number
          target?: number
        }
        Returns: {
          chunk: string
          chunk_index: number
          overlap: number
        }[]
      }
      claim_geocode_slot: { Args: Record<PropertyKey, never>; Returns: number }
      decide_user_approval: {
        Args: {
          decision: Database["public"]["Enums"]["approval_status"]
          target_user: string
        }
        Returns: undefined
      }
      delete_sample_data: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      disconnect_source: { Args: { _source: string }; Returns: number }
      disconnect_source_keeping: { Args: { _source: string }; Returns: number }
      ensure_app_trial: {
        Args: Record<PropertyKey, never>
        Returns: {
          ends_at: string
          started_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "app_trials"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finish_calendar_sync: {
        Args: {
          new_count: number
          owner: string
          sync_id: string
          sync_progress: Json
          updated_count: number
        }
        Returns: number
      }
      finish_drive_sync: {
        Args: {
          new_count: number
          owner: string
          sync_id: string
          sync_progress: Json
          updated_count: number
        }
        Returns: number
      }
      finish_garmin_sync: {
        Args: {
          new_count: number
          owner: string
          sync_id: string
          sync_progress: Json
          updated_count: number
        }
        Returns: number
      }
      finish_notion_sync:
        | {
            Args: {
              new_count: number
              sync_id: string
              sync_progress: Json
              updated_count: number
            }
            Returns: number
          }
        | {
            Args: {
              new_count: number
              owner: string
              sync_id: string
              sync_progress: Json
              updated_count: number
            }
            Returns: number
          }
      has_app_access: { Args: Record<PropertyKey, never>; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      health_stats: {
        Args: { p_from: string; p_group: string; p_to: string }
        Returns: Json
      }
      load_sample_data: { Args: Record<PropertyKey, never>; Returns: undefined }
      manage_invite_code: {
        Args: { action: string; expected_active_id?: string }
        Returns: undefined
      }
      plain_text: { Args: { value: string }; Returns: string }
      redeem_invite_code: { Args: { code: string }; Returns: Json }
      replace_connection_folders: {
        Args: { _connection_id: string; _folders: Json }
        Returns: number
      }
      reset_test_account: {
        Args: { final_state: string; target_user: string }
        Returns: undefined
      }
      search_chat_chunks: {
        Args: {
          max_chunks?: number
          only_documents?: string[]
          per_document?: number
          question: string
          require_match?: boolean
        }
        Returns: {
          chunk_count: number
          chunk_index: number
          content: string
          document_id: string
          modified_at: string
          overlap: number
          rank: number
          source: Database["public"]["Enums"]["document_source"]
          title: string
        }[]
      }
      search_chat_documents: {
        Args: { question: string }
        Returns: {
          document_id: string
          excerpt: string
          modified_at: string
          rank: number
          source: Database["public"]["Enums"]["document_source"]
          title: string
        }[]
      }
      search_chat_documents_by_date: {
        Args: { period_end?: string; period_start?: string; topic?: string }
        Returns: {
          document_id: string
          excerpt: string
          modified_at: string
          rank: number
          source: Database["public"]["Enums"]["document_source"]
          title: string
        }[]
      }
      set_test_account: {
        Args: { is_test: boolean; target_user: string }
        Returns: undefined
      }
      sleep_before_activities: {
        Args: {
          p_from: string
          p_limit: number
          p_min_distance: number
          p_to: string
          p_types: string[]
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "user"
      approval_status: "pendiente" | "aprobado" | "rechazado"
      connection_status: "conectado" | "desconectado" | "proximamente"
      document_source:
        | "notion"
        | "drive"
        | "dropbox"
        | "granola"
        | "garmin"
        | "gmail"
        | "calendar"
      document_status:
        | "indexado"
        | "procesando"
        | "error"
        | "sin_texto"
        | "revisar"
      document_type:
        | "nota"
        | "pdf"
        | "reunion"
        | "entreno"
        | "documento"
        | "presentacion"
        | "transcripcion"
        | "presentacion_html"
        | "evento"
        | "actividad"
      message_role: "user" | "assistant"
      sync_status: "en_curso" | "completada" | "error"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "user"],
      approval_status: ["pendiente", "aprobado", "rechazado"],
      connection_status: ["conectado", "desconectado", "proximamente"],
      document_source: [
        "notion",
        "drive",
        "dropbox",
        "granola",
        "garmin",
        "gmail",
        "calendar",
      ],
      document_status: [
        "indexado",
        "procesando",
        "error",
        "sin_texto",
        "revisar",
      ],
      document_type: [
        "nota",
        "pdf",
        "reunion",
        "entreno",
        "documento",
        "presentacion",
        "transcripcion",
        "presentacion_html",
        "evento",
        "actividad",
      ],
      message_role: ["user", "assistant"],
      sync_status: ["en_curso", "completada", "error"],
    },
  },
} as const
