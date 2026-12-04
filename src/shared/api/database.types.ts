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

export type Database = {
  graphql_public: {
    CompositeTypes: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
  }
  public: {
    CompositeTypes: {
      [_ in never]: never
    }
    Enums: {
      project_invite_status: "accepted" | "expired" | "pending" | "revoked"
      project_member_role: "admin" | "contributor" | "manager" | "viewer"
      task_type: "bug" | "epic" | "story" | "task"
    }
    Functions: {
      accept_team_invite: {
        Args: { p_token: string }
        Returns: {
          created_at: string
          role: Database["public"]["Enums"]["project_member_role"]
          team_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "team_members"
        }
      }
      add_task_comment: {
        Args: { p_body: string; p_parent_id?: string; p_task_id: string }
        Returns: string
      }
      archive_tasks: { Args: { p_task_ids: string[] }; Returns: number }
      assert_parent_task_may_archive: {
        Args: { p_task_id: string }
        Returns: undefined
      }
      assert_parent_task_may_delete: {
        Args: { p_task_id: string }
        Returns: undefined
      }
      assert_parent_task_may_enter_done: {
        Args: { p_task_id: string }
        Returns: undefined
      }
      assert_task_may_enter_done: {
        Args: { p_task_id: string }
        Returns: undefined
      }
      assert_task_not_archived: {
        Args: { task_uuid: string }
        Returns: undefined
      }
      assign_tasks_to_sprint: { Args: { p_updates: Json }; Returns: undefined }
      before_user_created_hook: { Args: { hook_event: Json }; Returns: Json }
      blocks_link_would_cycle: {
        Args: { p_source_task_id: string; p_target_task_id: string }
        Returns: boolean
      }
      can_create_project: { Args: { team_uuid: string }; Returns: boolean }
      can_create_tasks: { Args: { project_uuid: string }; Returns: boolean }
      can_delete_tasks: { Args: { project_uuid: string }; Returns: boolean }
      can_delete_team: { Args: { team_uuid: string }; Returns: boolean }
      can_edit_tasks: { Args: { project_uuid: string }; Returns: boolean }
      can_manage_board: { Args: { project_uuid: string }; Returns: boolean }
      can_manage_members: { Args: { project_uuid: string }; Returns: boolean }
      can_manage_project_settings: {
        Args: { project_uuid: string }
        Returns: boolean
      }
      can_manage_task_watcher: {
        Args: { p_project_id: string; p_target_user_id: string }
        Returns: boolean
      }
      can_manage_team_members: { Args: { team_uuid: string }; Returns: boolean }
      can_view_project: { Args: { project_uuid: string }; Returns: boolean }
      cancel_sprint: {
        Args: { p_sprint_id: string }
        Returns: {
          board_id: string
          canceled_at: null | string
          closed_at: null | string
          committed_task_ids: string[]
          completed_task_ids: string[]
          created_at: string
          created_by: null | string
          ends_on: null | string
          goal: null | string
          id: string
          name: string
          project_id: string
          started_at: null | string
          starts_on: null | string
          state: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "sprints"
        }
      }
      change_task_status: {
        Args: { p_column_id: string; p_task_id: string }
        Returns: undefined
      }
      claim_team_invite: {
        Args: { p_token: string }
        Returns: {
          accepted_by: null | string
          claimed_by: null | string
          created_at: string
          email: null | string
          expires_at: null | string
          id: string
          invited_by: string
          kind: string
          redeem_count: number
          role: Database["public"]["Enums"]["project_member_role"]
          status: Database["public"]["Enums"]["project_invite_status"]
          team_id: string
          token: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "team_invites"
        }
      }
      cleanup_notifications_for_user: { Args: never; Returns: undefined }
      clear_task_parent: { Args: { p_task_id: string }; Returns: undefined }
      close_sprint: {
        Args: {
          p_carryover_by_task_id?: Json
          p_completed_task_ids: string[]
          p_sprint_id: string
        }
        Returns: {
          board_id: string
          canceled_at: null | string
          closed_at: null | string
          committed_task_ids: string[]
          completed_task_ids: string[]
          created_at: string
          created_by: null | string
          ends_on: null | string
          goal: null | string
          id: string
          name: string
          project_id: string
          started_at: null | string
          starts_on: null | string
          state: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "sprints"
        }
      }
      confirm_team_invite: {
        Args: { p_invite_id: string; p_user_id: string }
        Returns: {
          created_at: string
          role: Database["public"]["Enums"]["project_member_role"]
          team_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "team_members"
        }
      }
      consume_edge_rate_limit: {
        Args: { p_bucket: string; p_limit: number; p_window_seconds: number }
        Returns: {
          allowed: boolean
          retry_after_sec: number
        }[]
      }
      create_board_with_columns: {
        Args: {
          p_base_branch: null | string
          p_is_development?: boolean
          p_name: string
          p_project_id: string
        }
        Returns: {
          allowed_head_patterns: string[]
          auto_assign_to_creator: boolean
          created_at: string
          default_task_type: Database["public"]["Enums"]["task_type"]
          id: string
          is_development: boolean
          merge_target_column_id: null | string
          merge_target_mode: string
          name: string
          position: number
          project_id: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "boards"
        }
      }
      create_project_with_repositories: {
        Args: {
          p_description?: string
          p_is_private?: boolean
          p_name: string
          p_repositories?: Json
          p_slug: string
          p_team_id: string
        }
        Returns: string
      }
      create_subtask: {
        Args: {
          p_parent_id: string
          p_sprint_id?: string
          p_task_type?: Database["public"]["Enums"]["task_type"]
          p_title: string
        }
        Returns: string
      }
      create_task: {
        Args: { p_board_id: string; p_options?: Json; p_title: string }
        Returns: string
      }
      create_task_link: {
        Args: {
          p_kind: string
          p_source_task_id: string
          p_target_task_id: string
        }
        Returns: string
      }
      custom_access_token_hook: { Args: { hook_event: Json }; Returns: Json }
      delete_board_column: {
        Args: {
          p_board_id: string
          p_column_id: string
          p_move_tasks_to?: string
        }
        Returns: number
      }
      delete_task_link: { Args: { p_link_id: string }; Returns: undefined }
      ensure_project_description_field: {
        Args: { p_project_id: string }
        Returns: undefined
      }
      extract_mentionee_ids: { Args: { p_html: string }; Returns: string[] }
      fan_out_task_mentions: {
        Args: {
          p_comment_id?: string
          p_mentionee_ids: string[]
          p_source: string
          p_task_id: string
        }
        Returns: undefined
      }
      fan_out_task_notifications: {
        Args: { p_events: Json; p_task_id: string }
        Returns: undefined
      }
      get_board_flow_history: {
        Args: { p_board_id: string; p_since: string }
        Returns: Json
      }
      get_team_invite_by_token: {
        Args: { p_token: string }
        Returns: {
          claimed_by_me: boolean
          email_matches: boolean
          expires_at: string
          id: string
          is_claimed: boolean
          kind: string
          role: Database["public"]["Enums"]["project_member_role"]
          status: Database["public"]["Enums"]["project_invite_status"]
          team_id: string
          team_name: string
        }[]
      }
      has_open_blocker: {
        Args: { p_task: Database["public"]["Tables"]["tasks"]["Row"] }
        Returns: boolean
      }
      has_project_role: {
        Args: {
          allowed: Database["public"]["Enums"]["project_member_role"][]
          project_uuid: string
        }
        Returns: boolean
      }
      has_team_role: {
        Args: {
          allowed: Database["public"]["Enums"]["project_member_role"][]
          team_uuid: string
        }
        Returns: boolean
      }
      is_parent_task_sprint: {
        Args: { p_parent_id: string; p_sprint_id: string }
        Returns: boolean
      }
      is_project_member: { Args: { project_uuid: string }; Returns: boolean }
      is_project_owner: { Args: { project_uuid: string }; Returns: boolean }
      is_project_participant: {
        Args: { p_project_id: string; p_user_id: string }
        Returns: boolean
      }
      is_team_member: { Args: { team_uuid: string }; Returns: boolean }
      is_team_owner: { Args: { team_uuid: string }; Returns: boolean }
      is_trusted_system_call: { Args: never; Returns: boolean }
      list_notifications_for_recipient: {
        Args: {
          p_extra_patterns?: string[]
          p_limit?: number
          p_matched_kinds?: string[]
          p_offset?: number
          p_project_id?: string
          p_q?: string
        }
        Returns: {
          actor_avatar_url: null | string
          actor_first_name: null | string
          actor_id: null | string
          actor_last_name: null | string
          actor_username: null | string
          created_at: string
          id: string
          kind: string
          metadata: Json
          project_id: string
          read_at: null | string
          recipient_id: string
          task_id: string
          task_key: string
          task_title: string
        }[]
      }
      lock_sprint_for_task_membership: {
        Args: { p_sprint_id: string }
        Returns: undefined
      }
      log_mcp_action: {
        Args: {
          p_client_id?: string
          p_error_code?: string
          p_resource_id?: string
          p_resource_type?: string
          p_success?: boolean
          p_tool_name: string
        }
        Returns: undefined
      }
      mark_notifications_read: {
        Args: { p_notification_ids: string[] }
        Returns: undefined
      }
      mark_notifications_read_in_scope: {
        Args: { p_project_id?: string }
        Returns: undefined
      }
      move_project_label: {
        Args: { p_label_id: string; p_target_project_id: string }
        Returns: undefined
      }
      move_task_tree_to_board: {
        Args: {
          p_subtasks?: Json
          p_target_board_id: string
          p_target_sprint_id?: string
          p_target_status: string
          p_task_id: string
        }
        Returns: undefined
      }
      notification_always_on_kinds: { Args: never; Returns: string[] }
      notification_kind_search_text: {
        Args: { p_kind: string }
        Returns: string
      }
      notification_search_document: {
        Args: {
          p_kind: string
          p_metadata: Json
          p_project_name: string
          p_task_key: string
          p_task_title: string
        }
        Returns: string
      }
      notification_watcher_kinds: { Args: never; Returns: string[] }
      persist_task_moves: {
        Args: { p_board_id: string; p_updates: Json }
        Returns: undefined
      }
      project_epics: {
        Args: { p_project_id: string }
        Returns: {
          archived_at: null | string
          board_id: string
          created_at: string
          done_count: number
          epic_color: null | string
          id: string
          is_done: boolean
          points_done: number
          points_total: number
          status: string
          task_count: number
          task_key: string
          title: string
          unestimated_count: number
        }[]
      }
      project_member_role_of: {
        Args: { project_uuid: string }
        Returns: Database["public"]["Enums"]["project_member_role"]
      }
      project_repositories_cap: { Args: never; Returns: number }
      project_team_id: { Args: { project_uuid: string }; Returns: string }
      record_task_activity: {
        Args: { p_changes: Json; p_task_id: string }
        Returns: undefined
      }
      reorder_board_columns: {
        Args: { p_board_id: string; p_column_ids: string[] }
        Returns: undefined
      }
      replace_task_labels: {
        Args: { p_label_ids: string[]; p_task_id: string }
        Returns: undefined
      }
      set_board_done_column: {
        Args: { p_board_id: string; p_column_id: null | string }
        Returns: undefined
      }
      set_task_parent: {
        Args: { p_child_id: string; p_parent_id: string }
        Returns: undefined
      }
      start_sprint: {
        Args: { p_ends_on: string; p_sprint_id: string; p_starts_on: string }
        Returns: {
          board_id: string
          canceled_at: null | string
          closed_at: null | string
          committed_task_ids: string[]
          completed_task_ids: string[]
          created_at: string
          created_by: null | string
          ends_on: null | string
          goal: null | string
          id: string
          name: string
          project_id: string
          started_at: null | string
          starts_on: null | string
          state: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "sprints"
        }
      }
      task_change_source: { Args: never; Returns: string }
      task_is_archived: { Args: { task_uuid: string }; Returns: boolean }
      task_label_names: { Args: { p_task_id: string }; Returns: string[] }
      task_media_path_task_id: {
        Args: { object_name: string }
        Returns: string
      }
      task_person_reference: { Args: { p_user_id: string }; Returns: Json }
      task_status_reference: {
        Args: { p_board_id: string; p_status: string }
        Returns: Json
      }
      team_member_role_of: {
        Args: { team_uuid: string }
        Returns: Database["public"]["Enums"]["project_member_role"]
      }
      team_memberships_cap: { Args: never; Returns: number }
      team_projects_cap: { Args: never; Returns: number }
      teams_owned_cap: { Args: never; Returns: number }
      transfer_team_ownership: {
        Args: { p_new_owner_id: string; p_team_id: string }
        Returns: {
          created_at: string
          id: string
          name: string
          owner_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          isOneToOne: true
          isSetofReturn: false
          to: "teams"
        }
      }
      update_task_details: {
        Args: { p_label_ids?: string[]; p_patch?: Json; p_task_id: string }
        Returns: undefined
      }
      verified_github_repository: {
        Args: { p_github_repo_id: number }
        Returns: {
          github_default_branch: string
          github_full_name: string
          github_html_url: string
          is_private: boolean
        }[]
      }
    }
    Tables: {
      activity_log: {
        Insert: {
          action: string
          created_at?: string
          id?: string
          metadata?: Json
          project_id: string
          task_id: string
          user_id?: null | string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "activity_log_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "activity_log_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
          {
            columns: ["user_id"]
            foreignKeyName: "activity_log_user_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
        ]
        Row: {
          action: string
          created_at: string
          id: string
          metadata: Json
          project_id: string
          task_id: string
          user_id: null | string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          metadata?: Json
          project_id?: string
          task_id?: string
          user_id?: null | string
        }
      }
      board_columns: {
        Insert: {
          board_id: string
          created_at?: string
          id: string
          is_done?: boolean
          name: string
          position?: number
          project_id: string
        }
        Relationships: [
          {
            columns: ["board_id"]
            foreignKeyName: "board_columns_board_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "boards"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "board_columns_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
        ]
        Row: {
          board_id: string
          created_at: string
          id: string
          is_done: boolean
          name: string
          position: number
          project_id: string
        }
        Update: {
          board_id?: string
          created_at?: string
          id?: string
          is_done?: boolean
          name?: string
          position?: number
          project_id?: string
        }
      }
      board_repositories: {
        Insert: {
          base_branch: string
          board_id: string
          project_id: string
          repository_id: string
        }
        Relationships: [
          {
            columns: ["board_id"]
            foreignKeyName: "board_repositories_board_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "boards"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "board_repositories_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["repository_id"]
            foreignKeyName: "board_repositories_repository_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "project_repositories"
          },
        ]
        Row: {
          base_branch: string
          board_id: string
          project_id: string
          repository_id: string
        }
        Update: {
          base_branch?: string
          board_id?: string
          project_id?: string
          repository_id?: string
        }
      }
      boards: {
        Insert: {
          allowed_head_patterns?: string[]
          auto_assign_to_creator?: boolean
          created_at?: string
          default_task_type?: Database["public"]["Enums"]["task_type"]
          id?: string
          is_development?: boolean
          merge_target_column_id?: null | string
          merge_target_mode?: string
          name: string
          position?: number
          project_id: string
        }
        Relationships: [
          {
            columns: ["id", "merge_target_column_id"]
            foreignKeyName: "boards_merge_target_column_fkey"
            isOneToOne: false
            referencedColumns: ["board_id", "id"]
            referencedRelation: "board_columns"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "boards_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
        ]
        Row: {
          allowed_head_patterns: string[]
          auto_assign_to_creator: boolean
          created_at: string
          default_task_type: Database["public"]["Enums"]["task_type"]
          id: string
          is_development: boolean
          merge_target_column_id: null | string
          merge_target_mode: string
          name: string
          position: number
          project_id: string
        }
        Update: {
          allowed_head_patterns?: string[]
          auto_assign_to_creator?: boolean
          created_at?: string
          default_task_type?: Database["public"]["Enums"]["task_type"]
          id?: string
          is_development?: boolean
          merge_target_column_id?: null | string
          merge_target_mode?: string
          name?: string
          position?: number
          project_id?: string
        }
      }
      custom_field_definitions: {
        Insert: {
          applies_to: Database["public"]["Enums"]["task_type"][]
          created_at?: string
          id?: string
          name: string
          position?: number
          project_id: string
          system_key?: null | string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "custom_field_definitions_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
        ]
        Row: {
          applies_to: Database["public"]["Enums"]["task_type"][]
          created_at: string
          id: string
          name: string
          position: number
          project_id: string
          system_key: null | string
        }
        Update: {
          applies_to?: Database["public"]["Enums"]["task_type"][]
          created_at?: string
          id?: string
          name?: string
          position?: number
          project_id?: string
          system_key?: null | string
        }
      }
      edge_rate_limit_hits: {
        Insert: {
          bucket: string
          hit_at?: string
          id?: never
        }
        Relationships: []
        Row: {
          bucket: string
          hit_at: string
          id: number
        }
        Update: {
          bucket?: string
          hit_at?: string
          id?: never
        }
      }
      github_repository_verifications: {
        Insert: {
          github_default_branch: string
          github_full_name: string
          github_html_url: string
          github_repo_id: number
          is_private: boolean
          user_id: string
          verified_at?: string
        }
        Relationships: []
        Row: {
          github_default_branch: string
          github_full_name: string
          github_html_url: string
          github_repo_id: number
          is_private: boolean
          user_id: string
          verified_at: string
        }
        Update: {
          github_default_branch?: string
          github_full_name?: string
          github_html_url?: string
          github_repo_id?: number
          is_private?: boolean
          user_id?: string
          verified_at?: string
        }
      }
      labels: {
        Insert: {
          color: string
          created_at?: string
          custom_color?: null | string
          id?: string
          name: string
          project_id: string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "labels_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
        ]
        Row: {
          color: string
          created_at: string
          custom_color: null | string
          id: string
          name: string
          project_id: string
        }
        Update: {
          color?: string
          created_at?: string
          custom_color?: null | string
          id?: string
          name?: string
          project_id?: string
        }
      }
      mcp_action_log: {
        Insert: {
          client_id?: null | string
          created_at?: string
          error_code?: null | string
          id?: string
          resource_id?: null | string
          resource_type?: null | string
          success?: boolean
          tool_name: string
          user_id?: string
        }
        Relationships: [
          {
            columns: ["user_id"]
            foreignKeyName: "mcp_action_log_user_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "users"
          },
        ]
        Row: {
          client_id: null | string
          created_at: string
          error_code: null | string
          id: string
          resource_id: null | string
          resource_type: null | string
          success: boolean
          tool_name: string
          user_id: string
        }
        Update: {
          client_id?: null | string
          created_at?: string
          error_code?: null | string
          id?: string
          resource_id?: null | string
          resource_type?: null | string
          success?: boolean
          tool_name?: string
          user_id?: string
        }
      }
      notifications: {
        Insert: {
          actor_id?: null | string
          created_at?: string
          id?: string
          kind: string
          metadata?: Json
          project_id: string
          read_at?: null | string
          recipient_id: string
          task_id: string
          task_key: string
          task_title: string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "notifications_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["recipient_id"]
            foreignKeyName: "notifications_recipient_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "notifications_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          actor_id: null | string
          created_at: string
          id: string
          kind: string
          metadata: Json
          project_id: string
          read_at: null | string
          recipient_id: string
          task_id: string
          task_key: string
          task_title: string
        }
        Update: {
          actor_id?: null | string
          created_at?: string
          id?: string
          kind?: string
          metadata?: Json
          project_id?: string
          read_at?: null | string
          recipient_id?: string
          task_id?: string
          task_key?: string
          task_title?: string
        }
      }
      profiles: {
        Insert: {
          avatar_url?: null | string
          created_at?: string
          first_name?: null | string
          github_id?: null | number
          github_login?: null | string
          id: string
          last_name?: null | string
          updated_at?: string
          username?: null | string
        }
        Relationships: []
        Row: {
          avatar_url: null | string
          created_at: string
          first_name: null | string
          github_id: null | number
          github_login: null | string
          id: string
          last_name: null | string
          updated_at: string
          username: null | string
        }
        Update: {
          avatar_url?: null | string
          created_at?: string
          first_name?: null | string
          github_id?: null | number
          github_login?: null | string
          id?: string
          last_name?: null | string
          updated_at?: string
          username?: null | string
        }
      }
      project_repositories: {
        Insert: {
          created_at?: string
          github_default_branch?: string
          github_full_name: string
          github_html_url: string
          github_repo_id: number
          id?: string
          is_private?: boolean
          project_id: string
          team_id: string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "project_repositories_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["team_id"]
            foreignKeyName: "project_repositories_team_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "teams"
          },
        ]
        Row: {
          created_at: string
          github_default_branch: string
          github_full_name: string
          github_html_url: string
          github_repo_id: number
          id: string
          is_private: boolean
          project_id: string
          team_id: string
        }
        Update: {
          created_at?: string
          github_default_branch?: string
          github_full_name?: string
          github_html_url?: string
          github_repo_id?: number
          id?: string
          is_private?: boolean
          project_id?: string
          team_id?: string
        }
      }
      project_task_sequences: {
        Insert: {
          next_val?: number
          project_id: string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "project_task_sequences_project_id_fkey"
            isOneToOne: true
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
        ]
        Row: {
          next_val: number
          project_id: string
        }
        Update: {
          next_val?: number
          project_id?: string
        }
      }
      projects: {
        Insert: {
          created_at?: string
          description?: null | string
          id?: string
          is_private?: boolean
          name: string
          slug: string
          team_id: string
          updated_at?: string
        }
        Relationships: [
          {
            columns: ["team_id"]
            foreignKeyName: "projects_team_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "teams"
          },
        ]
        Row: {
          created_at: string
          description: null | string
          id: string
          is_private: boolean
          name: string
          slug: string
          team_id: string
          updated_at: string
        }
        Update: {
          created_at?: string
          description?: null | string
          id?: string
          is_private?: boolean
          name?: string
          slug?: string
          team_id?: string
          updated_at?: string
        }
      }
      sprint_events: {
        Insert: {
          actor_id?: null | string
          created_at?: string
          event_type: string
          id?: string
          payload?: Json
          project_id: string
          sprint_id: string
          task_id?: null | string
        }
        Relationships: [
          {
            columns: ["actor_id"]
            foreignKeyName: "sprint_events_actor_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "sprint_events_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["sprint_id"]
            foreignKeyName: "sprint_events_sprint_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "sprints"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "sprint_events_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          actor_id: null | string
          created_at: string
          event_type: string
          id: string
          payload: Json
          project_id: string
          sprint_id: string
          task_id: null | string
        }
        Update: {
          actor_id?: null | string
          created_at?: string
          event_type?: string
          id?: string
          payload?: Json
          project_id?: string
          sprint_id?: string
          task_id?: null | string
        }
      }
      sprints: {
        Insert: {
          board_id: string
          canceled_at?: null | string
          closed_at?: null | string
          committed_task_ids?: string[]
          completed_task_ids?: string[]
          created_at?: string
          created_by?: null | string
          ends_on?: null | string
          goal?: null | string
          id?: string
          name: string
          project_id: string
          started_at?: null | string
          starts_on?: null | string
          state: string
        }
        Relationships: [
          {
            columns: ["board_id"]
            foreignKeyName: "sprints_board_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "boards"
          },
          {
            columns: ["created_by"]
            foreignKeyName: "sprints_created_by_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "sprints_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
        ]
        Row: {
          board_id: string
          canceled_at: null | string
          closed_at: null | string
          committed_task_ids: string[]
          completed_task_ids: string[]
          created_at: string
          created_by: null | string
          ends_on: null | string
          goal: null | string
          id: string
          name: string
          project_id: string
          started_at: null | string
          starts_on: null | string
          state: string
        }
        Update: {
          board_id?: string
          canceled_at?: null | string
          closed_at?: null | string
          committed_task_ids?: string[]
          completed_task_ids?: string[]
          created_at?: string
          created_by?: null | string
          ends_on?: null | string
          goal?: null | string
          id?: string
          name?: string
          project_id?: string
          started_at?: null | string
          starts_on?: null | string
          state?: string
        }
      }
      task_comments: {
        Insert: {
          author_id?: null | string
          body: string
          created_at?: string
          id?: string
          parent_id?: null | string
          project_id: string
          task_id: string
          updated_at?: string
        }
        Relationships: [
          {
            columns: ["author_id"]
            foreignKeyName: "task_comments_author_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["parent_id"]
            foreignKeyName: "task_comments_parent_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "task_comments"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "task_comments_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "task_comments_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          author_id: null | string
          body: string
          created_at: string
          id: string
          parent_id: null | string
          project_id: string
          task_id: string
          updated_at: string
        }
        Update: {
          author_id?: null | string
          body?: string
          created_at?: string
          id?: string
          parent_id?: null | string
          project_id?: string
          task_id?: string
          updated_at?: string
        }
      }
      task_custom_field_values: {
        Insert: {
          field_id: string
          task_id: string
          value?: string
        }
        Relationships: [
          {
            columns: ["field_id"]
            foreignKeyName: "task_custom_field_values_field_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "custom_field_definitions"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "task_custom_field_values_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          field_id: string
          task_id: string
          value: string
        }
        Update: {
          field_id?: string
          task_id?: string
          value?: string
        }
      }
      task_git_link_dismissals: {
        Insert: {
          created_at?: string
          dismissed_by?: null | string
          id?: string
          kind: string
          project_id: string
          repository_id: string
          task_id: string
          value: string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "task_git_link_dismissals_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["repository_id"]
            foreignKeyName: "task_git_link_dismissals_repository_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "project_repositories"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "task_git_link_dismissals_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          created_at: string
          dismissed_by: null | string
          id: string
          kind: string
          project_id: string
          repository_id: string
          task_id: string
          value: string
        }
        Update: {
          created_at?: string
          dismissed_by?: null | string
          id?: string
          kind?: string
          project_id?: string
          repository_id?: string
          task_id?: string
          value?: string
        }
      }
      task_git_links: {
        Insert: {
          branch_name?: null | string
          created_at?: string
          id?: string
          pr_number?: null | number
          pr_state?: null | string
          pr_url?: null | string
          project_id: string
          repository_id: string
          task_id: string
          updated_at?: string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "task_git_links_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["repository_id"]
            foreignKeyName: "task_git_links_repository_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "project_repositories"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "task_git_links_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          branch_name: null | string
          created_at: string
          id: string
          pr_number: null | number
          pr_state: null | string
          pr_url: null | string
          project_id: string
          repository_id: string
          task_id: string
          updated_at: string
        }
        Update: {
          branch_name?: null | string
          created_at?: string
          id?: string
          pr_number?: null | number
          pr_state?: null | string
          pr_url?: null | string
          project_id?: string
          repository_id?: string
          task_id?: string
          updated_at?: string
        }
      }
      task_labels: {
        Insert: {
          label_id: string
          task_id: string
        }
        Relationships: [
          {
            columns: ["label_id"]
            foreignKeyName: "task_labels_label_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "labels"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "task_labels_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          label_id: string
          task_id: string
        }
        Update: {
          label_id?: string
          task_id?: string
        }
      }
      task_links: {
        Insert: {
          created_at?: string
          created_by?: null | string
          id?: string
          kind: string
          project_id: string
          source_task_id: string
          target_task_id: string
        }
        Relationships: [
          {
            columns: ["created_by"]
            foreignKeyName: "task_links_created_by_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "task_links_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["source_task_id"]
            foreignKeyName: "task_links_source_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
          {
            columns: ["target_task_id"]
            foreignKeyName: "task_links_target_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          created_at: string
          created_by: null | string
          id: string
          kind: string
          project_id: string
          source_task_id: string
          target_task_id: string
        }
        Update: {
          created_at?: string
          created_by?: null | string
          id?: string
          kind?: string
          project_id?: string
          source_task_id?: string
          target_task_id?: string
        }
      }
      task_status_changes: {
        Insert: {
          board_id: string
          changed_at?: string
          from_status?: null | string
          from_status_name?: null | string
          id?: string
          project_id: string
          source?: string
          task_id: string
          to_status: string
          to_status_name?: null | string
        }
        Relationships: [
          {
            columns: ["board_id"]
            foreignKeyName: "task_status_changes_board_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "boards"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "task_status_changes_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "task_status_changes_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
        ]
        Row: {
          board_id: string
          changed_at: string
          from_status: null | string
          from_status_name: null | string
          id: string
          project_id: string
          source: string
          task_id: string
          to_status: string
          to_status_name: null | string
        }
        Update: {
          board_id?: string
          changed_at?: string
          from_status?: null | string
          from_status_name?: null | string
          id?: string
          project_id?: string
          source?: string
          task_id?: string
          to_status?: string
          to_status_name?: null | string
        }
      }
      task_watchers: {
        Insert: {
          created_at?: string
          project_id: string
          task_id: string
          user_id: string
        }
        Relationships: [
          {
            columns: ["project_id"]
            foreignKeyName: "task_watchers_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["task_id"]
            foreignKeyName: "task_watchers_task_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
          {
            columns: ["task_id", "project_id"]
            foreignKeyName: "task_watchers_task_project_fkey"
            isOneToOne: false
            referencedColumns: ["id", "project_id"]
            referencedRelation: "tasks"
          },
          {
            columns: ["user_id"]
            foreignKeyName: "task_watchers_user_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
        ]
        Row: {
          created_at: string
          project_id: string
          task_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          task_id?: string
          user_id?: string
        }
      }
      tasks: {
        Insert: {
          archived_at?: null | string
          archived_by?: null | string
          assignee_id?: null | string
          author_id?: null | string
          board_id: string
          created_at?: string
          deadline?: null | string
          description?: null | string
          epic_color?: null | string
          epic_id?: null | string
          estimate?: null | number
          id?: string
          linked_commit_sha?: null | string
          parent_id?: null | string
          position?: number
          priority?: null | string
          project_id: string
          sprint_id?: null | string
          sprint_position?: null | number
          status: string
          task_key: string
          task_type?: Database["public"]["Enums"]["task_type"]
          title: string
        }
        Relationships: [
          {
            columns: ["archived_by"]
            foreignKeyName: "tasks_archived_by_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["assignee_id"]
            foreignKeyName: "tasks_assignee_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["author_id"]
            foreignKeyName: "tasks_author_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["board_id"]
            foreignKeyName: "tasks_board_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "boards"
          },
          {
            columns: ["epic_id"]
            foreignKeyName: "tasks_epic_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
          {
            columns: ["parent_id"]
            foreignKeyName: "tasks_parent_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "tasks"
          },
          {
            columns: ["project_id"]
            foreignKeyName: "tasks_project_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "projects"
          },
          {
            columns: ["sprint_id"]
            foreignKeyName: "tasks_sprint_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "sprints"
          },
        ]
        Row: {
          archived_at: null | string
          archived_by: null | string
          assignee_id: null | string
          author_id: null | string
          board_id: string
          created_at: string
          deadline: null | string
          description: null | string
          epic_color: null | string
          epic_id: null | string
          estimate: null | number
          id: string
          linked_commit_sha: null | string
          parent_id: null | string
          position: number
          priority: null | string
          project_id: string
          sprint_id: null | string
          sprint_position: null | number
          status: string
          task_key: string
          task_type: Database["public"]["Enums"]["task_type"]
          title: string
        }
        Update: {
          archived_at?: null | string
          archived_by?: null | string
          assignee_id?: null | string
          author_id?: null | string
          board_id?: string
          created_at?: string
          deadline?: null | string
          description?: null | string
          epic_color?: null | string
          epic_id?: null | string
          estimate?: null | number
          id?: string
          linked_commit_sha?: null | string
          parent_id?: null | string
          position?: number
          priority?: null | string
          project_id?: string
          sprint_id?: null | string
          sprint_position?: null | number
          status?: string
          task_key?: string
          task_type?: Database["public"]["Enums"]["task_type"]
          title?: string
        }
      }
      team_invites: {
        Insert: {
          accepted_by?: null | string
          claimed_by?: null | string
          created_at?: string
          email?: null | string
          expires_at?: null | string
          id?: string
          invited_by: string
          kind?: string
          redeem_count?: number
          role: Database["public"]["Enums"]["project_member_role"]
          status?: Database["public"]["Enums"]["project_invite_status"]
          team_id: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            columns: ["accepted_by"]
            foreignKeyName: "team_invites_accepted_by_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["claimed_by"]
            foreignKeyName: "team_invites_claimed_by_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["invited_by"]
            foreignKeyName: "team_invites_invited_by_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
          {
            columns: ["team_id"]
            foreignKeyName: "team_invites_team_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "teams"
          },
        ]
        Row: {
          accepted_by: null | string
          claimed_by: null | string
          created_at: string
          email: null | string
          expires_at: null | string
          id: string
          invited_by: string
          kind: string
          redeem_count: number
          role: Database["public"]["Enums"]["project_member_role"]
          status: Database["public"]["Enums"]["project_invite_status"]
          team_id: string
          token: string
          updated_at: string
        }
        Update: {
          accepted_by?: null | string
          claimed_by?: null | string
          created_at?: string
          email?: null | string
          expires_at?: null | string
          id?: string
          invited_by?: string
          kind?: string
          redeem_count?: number
          role?: Database["public"]["Enums"]["project_member_role"]
          status?: Database["public"]["Enums"]["project_invite_status"]
          team_id?: string
          token?: string
          updated_at?: string
        }
      }
      team_members: {
        Insert: {
          created_at?: string
          role: Database["public"]["Enums"]["project_member_role"]
          team_id: string
          updated_at?: string
          user_id: string
        }
        Relationships: [
          {
            columns: ["team_id"]
            foreignKeyName: "team_members_team_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "teams"
          },
          {
            columns: ["user_id"]
            foreignKeyName: "team_members_user_id_fkey"
            isOneToOne: false
            referencedColumns: ["id"]
            referencedRelation: "profiles"
          },
        ]
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["project_member_role"]
          team_id: string
          updated_at: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["project_member_role"]
          team_id?: string
          updated_at?: string
          user_id?: string
        }
      }
      teams: {
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id: string
          updated_at?: string
        }
        Relationships: []
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
          updated_at: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          updated_at?: string
        }
      }
    }
    Views: {
      [_ in never]: never
    }
  }
}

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

export type Json =
  | boolean
  | Json[]
  | null
  | number
  | string
  | { [key: string]: Json | undefined }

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

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      project_invite_status: ["pending", "accepted", "expired", "revoked"],
      project_member_role: ["admin", "manager", "contributor", "viewer"],
      task_type: ["epic", "task", "bug", "story"],
    },
  },
} as const

