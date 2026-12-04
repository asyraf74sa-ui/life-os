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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ai_runs: {
        Row: {
          amount: number | null
          cost_basis: string | null
          credits: number | null
          currency: string | null
          effort: string | null
          id: string
          model: string | null
          observed_at: string
          owner_id: string
          runtime_provenance: string | null
          runtime_seconds: number | null
          source_reference: string | null
          surface: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          cost_basis?: string | null
          credits?: number | null
          currency?: string | null
          effort?: string | null
          id?: string
          model?: string | null
          observed_at?: string
          owner_id?: string
          runtime_provenance?: string | null
          runtime_seconds?: number | null
          source_reference?: string | null
          surface?: string | null
          task_id: string
        }
        Update: {
          amount?: number | null
          cost_basis?: string | null
          credits?: number | null
          currency?: string | null
          effort?: string | null
          id?: string
          model?: string | null
          observed_at?: string
          owner_id?: string
          runtime_provenance?: string | null
          runtime_seconds?: number | null
          source_reference?: string | null
          surface?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_runs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["owner_id"]
          },
          {
            foreignKeyName: "ai_runs_owner_id_task_id_fkey"
            columns: ["owner_id", "task_id"]
            isOneToOne: false
            referencedRelation: "delegated_tasks"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      delegated_tasks: {
        Row: {
          acceptance_checks: string
          accepted_at: string | null
          constraints_and_risk: string | null
          created_at: string
          evidence: string | null
          execution_type: string
          expected_output: string
          id: string
          manual_fallback: string | null
          next_action: string | null
          owner_id: string
          project_id: string | null
          scope: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          acceptance_checks: string
          accepted_at?: string | null
          constraints_and_risk?: string | null
          created_at?: string
          evidence?: string | null
          execution_type?: string
          expected_output: string
          id?: string
          manual_fallback?: string | null
          next_action?: string | null
          owner_id?: string
          project_id?: string | null
          scope: string
          status?: string
          title: string
        }
        Update: {
          acceptance_checks?: string
          accepted_at?: string | null
          constraints_and_risk?: string | null
          created_at?: string
          evidence?: string | null
          execution_type?: string
          expected_output?: string
          id?: string
          manual_fallback?: string | null
          next_action?: string | null
          owner_id?: string
          project_id?: string | null
          scope?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "delegated_tasks_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["owner_id"]
          },
          {
            foreignKeyName: "delegated_tasks_owner_id_project_id_fkey"
            columns: ["owner_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      entry_revisions: {
        Row: {
          after_record: NonNullable<Json>
          before_record: Json | null
          entry_id: string | null
          id: string
          operation: string
          owner_id: string
          recorded_at: string
          wake_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          after_record: NonNullable<Json>
          before_record?: Json | null
          entry_id?: string | null
          id?: string
          operation: string
          owner_id: string
          recorded_at: string
          wake_session_id?: string | null
        }
        Update: {
          after_record?: NonNullable<Json>
          before_record?: Json | null
          entry_id?: string | null
          id?: string
          operation?: string
          owner_id?: string
          recorded_at?: string
          wake_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entry_revisions_owner_id_entry_id_fkey"
            columns: ["owner_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "time_entries"
            referencedColumns: ["owner_id", "id"]
          },
          {
            foreignKeyName: "entry_revisions_owner_id_wake_session_id_fkey"
            columns: ["owner_id", "wake_session_id"]
            isOneToOne: false
            referencedRelation: "wake_sessions"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      objectives: {
        Row: {
          owner_id: string
          project_id: string | null
          sequence: number
          slot: number
          status: string
          title: string
          wake_session_id: string
        }
        ComputedFields: never
        Insert: {
          owner_id: string
          project_id?: string | null
          sequence: number
          slot: number
          status: string
          title: string
          wake_session_id: string
        }
        Update: {
          owner_id?: string
          project_id?: string | null
          sequence?: number
          slot?: number
          status?: string
          title?: string
          wake_session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "objectives_owner_id_project_id_fkey"
            columns: ["owner_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["owner_id", "id"]
          },
          {
            foreignKeyName: "objectives_owner_id_wake_session_id_sequence_fkey"
            columns: ["owner_id", "wake_session_id", "sequence"]
            isOneToOne: false
            referencedRelation: "plan_revisions"
            referencedColumns: ["owner_id", "wake_session_id", "sequence"]
          },
        ]
      }
      plan_revisions: {
        Row: {
          available_minutes: number | null
          committed_minutes: number | null
          effective_at: string
          mode: string
          owner_id: string
          period: string
          purposeful_minutes: number | null
          reason: string | null
          sequence: number
          wake_session_id: string
        }
        ComputedFields: never
        Insert: {
          available_minutes?: number | null
          committed_minutes?: number | null
          effective_at: string
          mode: string
          owner_id: string
          period: string
          purposeful_minutes?: number | null
          reason?: string | null
          sequence: number
          wake_session_id: string
        }
        Update: {
          available_minutes?: number | null
          committed_minutes?: number | null
          effective_at?: string
          mode?: string
          owner_id?: string
          period?: string
          purposeful_minutes?: number | null
          reason?: string | null
          sequence?: number
          wake_session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_revisions_owner_id_wake_session_id_fkey"
            columns: ["owner_id", "wake_session_id"]
            isOneToOne: false
            referencedRelation: "wake_sessions"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          owner_id: string
          state_revision: number
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          owner_id: string
          state_revision?: number
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          owner_id?: string
          state_revision?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          archived_at: string | null
          category: Database["public"]["Enums"]["activity_category"]
          created_at: string
          id: string
          next_action: string | null
          owner_id: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category: Database["public"]["Enums"]["activity_category"]
          created_at?: string
          id?: string
          next_action?: string | null
          owner_id?: string
          status?: string
          title: string
        }
        Update: {
          archived_at?: string | null
          category?: Database["public"]["Enums"]["activity_category"]
          created_at?: string
          id?: string
          next_action?: string | null
          owner_id?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["owner_id"]
          },
        ]
      }
      time_entries: {
        Row: {
          ai_involvement: string | null
          category: Database["public"]["Enums"]["activity_category"] | null
          delegated_task_id: string | null
          ended_at: string | null
          id: string
          kind: string
          label: string | null
          owner_id: string
          project_id: string | null
          purposeful: boolean | null
          source: string
          started_at: string
          updated_at: string
          voided_at: string | null
          wake_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_involvement?: string | null
          category?: Database["public"]["Enums"]["activity_category"] | null
          delegated_task_id?: string | null
          ended_at?: string | null
          id?: string
          kind: string
          label?: string | null
          owner_id: string
          project_id?: string | null
          purposeful?: boolean | null
          source: string
          started_at: string
          updated_at?: string
          voided_at?: string | null
          wake_session_id?: string | null
        }
        Update: {
          ai_involvement?: string | null
          category?: Database["public"]["Enums"]["activity_category"] | null
          delegated_task_id?: string | null
          ended_at?: string | null
          id?: string
          kind?: string
          label?: string | null
          owner_id?: string
          project_id?: string | null
          purposeful?: boolean | null
          source?: string
          started_at?: string
          updated_at?: string
          voided_at?: string | null
          wake_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_owner_id_delegated_task_id_fkey"
            columns: ["owner_id", "delegated_task_id"]
            isOneToOne: false
            referencedRelation: "delegated_tasks"
            referencedColumns: ["owner_id", "id"]
          },
          {
            foreignKeyName: "time_entries_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["owner_id"]
          },
          {
            foreignKeyName: "time_entries_owner_id_project_id_fkey"
            columns: ["owner_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["owner_id", "id"]
          },
          {
            foreignKeyName: "time_entries_owner_id_wake_session_id_fkey"
            columns: ["owner_id", "wake_session_id"]
            isOneToOne: false
            referencedRelation: "wake_sessions"
            referencedColumns: ["owner_id", "id"]
          },
        ]
      }
      wake_sessions: {
        Row: {
          ended_at: string | null
          id: string
          owner_id: string
          timezone: string
          wake_at: string
          wake_date: string | null
        }
        ComputedFields: never
        Insert: {
          ended_at?: string | null
          id?: string
          owner_id: string
          timezone: string
          wake_at: string
          wake_date?: never
        }
        Update: {
          ended_at?: string | null
          id?: string
          owner_id?: string
          timezone?: string
          wake_at?: string
          wake_date?: never
        }
        Relationships: [
          {
            foreignKeyName: "wake_sessions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["owner_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      change_tracker: {
        Args: {
          p_ai_involvement?: string
          p_apply_metadata?: boolean
          p_category?: Database["public"]["Enums"]["activity_category"]
          p_ended_at?: string
          p_expected_entry?: string
          p_expected_revision: number
          p_expected_session?: string
          p_label?: string
          p_operation: Database["public"]["Enums"]["tracker_operation"]
          p_project?: string
          p_purposeful?: boolean
          p_request_id: string
          p_started_at?: string
          p_target_entry?: string
          p_target_session?: string
          p_task?: string
        }
        Returns: Json
      }
      export_life_os: { Args: Record<PropertyKey, never>; Returns: Json }
      read_plan: { Args: { p_session: string }; Returns: Json }
      save_plan: {
        Args: {
          p_available: number
          p_committed: number
          p_mode: string
          p_objectives: Json
          p_purposeful: number
          p_reason: string
          p_request_id: string
          p_reset: boolean
          p_sequence: number
          p_session: string
        }
        Returns: Json
      }
      tracker_snapshot: { Args: { p_session_id?: string }; Returns: Json }
      weekly_review: { Args: { p_monday?: string }; Returns: Json }
    }
    Enums: {
      activity_category:
        | "income_maintenance"
        | "income_expansion"
        | "personal_development"
        | "physical_health"
        | "relationships"
        | "personal_responsibilities"
        | "leisure"
      tracker_operation:
        | "wake"
        | "start"
        | "switch"
        | "stop"
        | "end"
        | "sleep"
        | "add"
        | "edit"
        | "void"
        | "add_window"
        | "edit_window"
        | "add_sleep"
        | "edit_sleep"
        | "void_sleep"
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
      activity_category: [
        "income_maintenance",
        "income_expansion",
        "personal_development",
        "physical_health",
        "relationships",
        "personal_responsibilities",
        "leisure",
      ],
      tracker_operation: [
        "wake",
        "start",
        "switch",
        "stop",
        "end",
        "sleep",
        "add",
        "edit",
        "void",
        "add_window",
        "edit_window",
        "add_sleep",
        "edit_sleep",
        "void_sleep",
      ],
    },
  },
} as const
