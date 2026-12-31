
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": string,"created_at": string,"id": string,"metadata": NonNullable<Json>,"project_id": string,"task_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"project_id": string,"task_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"project_id"?: string,"task_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_log_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activity_log_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activity_log_task_project_fkey"
      columns: ["task_id","project_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","project_id"]
    },{
      foreignKeyName: "activity_log_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"board_columns": {
                  Row: {
                    "board_id": string,"created_at": string,"id": string,"is_done": boolean,"name": string,"position": number,"project_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "board_id": string,"created_at"?: string,"id": string,"is_done"?: boolean,"name": string,"position"?: number,"project_id": string
                  }
                  Update: {
                    "board_id"?: string,"created_at"?: string,"id"?: string,"is_done"?: boolean,"name"?: string,"position"?: number,"project_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "board_columns_board_id_fkey"
      columns: ["board_id"]
isOneToOne: false
      referencedRelation: "boards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "board_columns_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"board_repositories": {
                  Row: {
                    "base_branch": string,"board_id": string,"project_id": string,"repository_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_branch": string,"board_id": string,"project_id": string,"repository_id": string
                  }
                  Update: {
                    "base_branch"?: string,"board_id"?: string,"project_id"?: string,"repository_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "board_repositories_board_id_fkey"
      columns: ["board_id"]
isOneToOne: false
      referencedRelation: "boards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "board_repositories_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "board_repositories_repository_id_fkey"
      columns: ["repository_id"]
isOneToOne: false
      referencedRelation: "project_repositories"
      referencedColumns: ["id"]
    }
                  ]
                },"boards": {
                  Row: {
                    "allowed_head_patterns": (string)[],"auto_assign_to_creator": boolean,"created_at": string,"default_task_type": Database["public"]['Enums']["task_type"],"id": string,"is_development": boolean,"merge_target_column_id": string | null,"merge_target_mode": string,"name": string,"position": number,"project_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed_head_patterns"?: (string)[],"auto_assign_to_creator"?: boolean,"created_at"?: string,"default_task_type"?: Database["public"]['Enums']["task_type"],"id"?: string,"is_development"?: boolean,"merge_target_column_id"?: string | null,"merge_target_mode"?: string,"name": string,"position"?: number,"project_id": string
                  }
                  Update: {
                    "allowed_head_patterns"?: (string)[],"auto_assign_to_creator"?: boolean,"created_at"?: string,"default_task_type"?: Database["public"]['Enums']["task_type"],"id"?: string,"is_development"?: boolean,"merge_target_column_id"?: string | null,"merge_target_mode"?: string,"name"?: string,"position"?: number,"project_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "boards_merge_target_column_fkey"
      columns: ["id","merge_target_column_id"]
isOneToOne: false
      referencedRelation: "board_columns"
      referencedColumns: ["board_id","id"]
    },{
      foreignKeyName: "boards_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"custom_field_definitions": {
                  Row: {
                    "applies_to": (Database["public"]['Enums']["task_type"])[],"created_at": string,"id": string,"name": string,"position": number,"project_id": string,"system_key": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "applies_to": (Database["public"]['Enums']["task_type"])[],"created_at"?: string,"id"?: string,"name": string,"position"?: number,"project_id": string,"system_key"?: string | null
                  }
                  Update: {
                    "applies_to"?: (Database["public"]['Enums']["task_type"])[],"created_at"?: string,"id"?: string,"name"?: string,"position"?: number,"project_id"?: string,"system_key"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "custom_field_definitions_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"edge_rate_limit_hits": {
                  Row: {
                    "bucket": string,"hit_at": string,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"hit_at"?: string,"id"?: never
                  }
                  Update: {
                    "bucket"?: string,"hit_at"?: string,"id"?: never
                  }
                  Relationships: [
                    
                  ]
                },"github_repository_verifications": {
                  Row: {
                    "github_default_branch": string,"github_full_name": string,"github_html_url": string,"github_repo_id": number,"is_private": boolean,"user_id": string,"verified_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "github_default_branch": string,"github_full_name": string,"github_html_url": string,"github_repo_id": number,"is_private": boolean,"user_id": string,"verified_at"?: string
                  }
                  Update: {
                    "github_default_branch"?: string,"github_full_name"?: string,"github_html_url"?: string,"github_repo_id"?: number,"is_private"?: boolean,"user_id"?: string,"verified_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"github_user_tokens": {
                  Row: {
                    "access_expires_at": string,"encrypted_pair": string,"identity_id": string,"owner_verified": boolean,"refresh_lease_until": string | null,"updated_at": string,"user_id": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_expires_at": string,"encrypted_pair": string,"identity_id": string,"owner_verified": boolean,"refresh_lease_until"?: string | null,"updated_at"?: string,"user_id": string,"version"?: string
                  }
                  Update: {
                    "access_expires_at"?: string,"encrypted_pair"?: string,"identity_id"?: string,"owner_verified"?: boolean,"refresh_lease_until"?: string | null,"updated_at"?: string,"user_id"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"labels": {
                  Row: {
                    "color": string,"created_at": string,"custom_color": string | null,"id": string,"name": string,"project_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color": string,"created_at"?: string,"custom_color"?: string | null,"id"?: string,"name": string,"project_id": string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"custom_color"?: string | null,"id"?: string,"name"?: string,"project_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "labels_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"mcp_action_log": {
                  Row: {
                    "client_id": string | null,"created_at": string,"error_code": string | null,"id": string,"resource_id": string | null,"resource_type": string | null,"success": boolean,"tool_name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"error_code"?: string | null,"id"?: string,"resource_id"?: string | null,"resource_type"?: string | null,"success"?: boolean,"tool_name": string,"user_id"?: string
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"error_code"?: string | null,"id"?: string,"resource_id"?: string | null,"resource_type"?: string | null,"success"?: boolean,"tool_name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"id": string,"kind": string,"metadata": NonNullable<Json>,"project_id": string,"read_at": string | null,"recipient_id": string,"search_vector": unknown,"task_id": string,"task_key": string,"task_title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: string,"kind": string,"metadata"?: NonNullable<Json>,"project_id": string,"read_at"?: string | null,"recipient_id": string,"search_vector"?: unknown,"task_id": string,"task_key": string,"task_title": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"metadata"?: NonNullable<Json>,"project_id"?: string,"read_at"?: string | null,"recipient_id"?: string,"search_vector"?: unknown,"task_id"?: string,"task_key"?: string,"task_title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"first_name": string | null,"github_id": number | null,"github_login": string | null,"id": string,"last_name": string | null,"updated_at": string,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"first_name"?: string | null,"github_id"?: number | null,"github_login"?: string | null,"id": string,"last_name"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"first_name"?: string | null,"github_id"?: number | null,"github_login"?: string | null,"id"?: string,"last_name"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"project_repositories": {
                  Row: {
                    "created_at": string,"github_default_branch": string,"github_full_name": string,"github_html_url": string,"github_repo_id": number,"id": string,"is_private": boolean,"project_id": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"github_default_branch"?: string,"github_full_name": string,"github_html_url": string,"github_repo_id": number,"id"?: string,"is_private"?: boolean,"project_id": string,"team_id": string
                  }
                  Update: {
                    "created_at"?: string,"github_default_branch"?: string,"github_full_name"?: string,"github_html_url"?: string,"github_repo_id"?: number,"id"?: string,"is_private"?: boolean,"project_id"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_repositories_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_repositories_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"project_task_sequences": {
                  Row: {
                    "next_val": number,"project_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "next_val"?: number,"project_id": string
                  }
                  Update: {
                    "next_val"?: number,"project_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_task_sequences_project_id_fkey"
      columns: ["project_id"]
isOneToOne: true
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"is_private": boolean,"name": string,"slug": string,"team_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"is_private"?: boolean,"name": string,"slug": string,"team_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"is_private"?: boolean,"name"?: string,"slug"?: string,"team_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_filters": {
                  Row: {
                    "author_id": string | null,"created_at": string,"id": string,"name": string,"project_id": string,"query": NonNullable<Json>,"updated_at": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"created_at"?: string,"id"?: string,"name": string,"project_id": string,"query"?: NonNullable<Json>,"updated_at"?: string,"visibility"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"created_at"?: string,"id"?: string,"name"?: string,"project_id"?: string,"query"?: NonNullable<Json>,"updated_at"?: string,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_filters_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_events": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"event_type": string,"id": string,"payload": NonNullable<Json>,"project_id": string,"sprint_id": string,"task_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"event_type": string,"id"?: string,"payload"?: NonNullable<Json>,"project_id": string,"sprint_id": string,"task_id"?: string | null
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"event_type"?: string,"id"?: string,"payload"?: NonNullable<Json>,"project_id"?: string,"sprint_id"?: string,"task_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_events_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_events_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_events_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"sprints": {
                  Row: {
                    "board_id": string,"canceled_at": string | null,"closed_at": string | null,"committed_task_ids": (string)[],"completed_task_ids": (string)[],"created_at": string,"created_by": string | null,"ends_on": string | null,"goal": string | null,"id": string,"name": string,"project_id": string,"started_at": string | null,"starts_on": string | null,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "board_id": string,"canceled_at"?: string | null,"closed_at"?: string | null,"committed_task_ids"?: (string)[],"completed_task_ids"?: (string)[],"created_at"?: string,"created_by"?: string | null,"ends_on"?: string | null,"goal"?: string | null,"id"?: string,"name": string,"project_id": string,"started_at"?: string | null,"starts_on"?: string | null,"state": string
                  }
                  Update: {
                    "board_id"?: string,"canceled_at"?: string | null,"closed_at"?: string | null,"committed_task_ids"?: (string)[],"completed_task_ids"?: (string)[],"created_at"?: string,"created_by"?: string | null,"ends_on"?: string | null,"goal"?: string | null,"id"?: string,"name"?: string,"project_id"?: string,"started_at"?: string | null,"starts_on"?: string | null,"state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprints_board_id_fkey"
      columns: ["board_id"]
isOneToOne: false
      referencedRelation: "boards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprints_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprints_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"task_comments": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"id": string,"parent_id": string | null,"project_id": string,"search_text": string | null,"search_vector": unknown,"task_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"created_at"?: string,"id"?: string,"parent_id"?: string | null,"project_id": string,"search_text"?: never,"search_vector"?: never,"task_id": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"id"?: string,"parent_id"?: string | null,"project_id"?: string,"search_text"?: never,"search_vector"?: never,"task_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_comments_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "task_comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_comments_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_comments_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_comments_task_project_fkey"
      columns: ["task_id","project_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","project_id"]
    }
                  ]
                },"task_custom_field_values": {
                  Row: {
                    "field_id": string,"task_id": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "field_id": string,"task_id": string,"value"?: string
                  }
                  Update: {
                    "field_id"?: string,"task_id"?: string,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_custom_field_values_field_id_fkey"
      columns: ["field_id"]
isOneToOne: false
      referencedRelation: "custom_field_definitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_custom_field_values_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"task_git_link_dismissals": {
                  Row: {
                    "created_at": string,"dismissed_by": string | null,"id": string,"kind": string,"project_id": string,"repository_id": string,"task_id": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dismissed_by"?: string | null,"id"?: string,"kind": string,"project_id": string,"repository_id": string,"task_id": string,"value": string
                  }
                  Update: {
                    "created_at"?: string,"dismissed_by"?: string | null,"id"?: string,"kind"?: string,"project_id"?: string,"repository_id"?: string,"task_id"?: string,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_git_link_dismissals_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_git_link_dismissals_repository_id_fkey"
      columns: ["repository_id"]
isOneToOne: false
      referencedRelation: "project_repositories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_git_link_dismissals_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"task_git_links": {
                  Row: {
                    "branch_name": string | null,"created_at": string,"id": string,"pr_number": number | null,"pr_state": string | null,"pr_url": string | null,"project_id": string,"repository_id": string,"task_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_name"?: string | null,"created_at"?: string,"id"?: string,"pr_number"?: number | null,"pr_state"?: string | null,"pr_url"?: string | null,"project_id": string,"repository_id": string,"task_id": string,"updated_at"?: string
                  }
                  Update: {
                    "branch_name"?: string | null,"created_at"?: string,"id"?: string,"pr_number"?: number | null,"pr_state"?: string | null,"pr_url"?: string | null,"project_id"?: string,"repository_id"?: string,"task_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_git_links_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_git_links_repository_id_fkey"
      columns: ["repository_id"]
isOneToOne: false
      referencedRelation: "project_repositories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_git_links_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"task_labels": {
                  Row: {
                    "label_id": string,"task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "label_id": string,"task_id": string
                  }
                  Update: {
                    "label_id"?: string,"task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_labels_label_id_fkey"
      columns: ["label_id"]
isOneToOne: false
      referencedRelation: "labels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_labels_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"task_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"kind": string,"project_id": string,"source_task_id": string,"target_task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": string,"project_id": string,"source_task_id": string,"target_task_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"project_id"?: string,"source_task_id"?: string,"target_task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_links_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_links_source_task_id_fkey"
      columns: ["source_task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_links_target_task_id_fkey"
      columns: ["target_task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"task_status_changes": {
                  Row: {
                    "board_id": string | null,"changed_at": string,"from_status": string | null,"from_status_name": string | null,"id": string,"project_id": string,"source": string,"task_id": string,"to_status": string,"to_status_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "board_id"?: string | null,"changed_at"?: string,"from_status"?: string | null,"from_status_name"?: string | null,"id"?: string,"project_id": string,"source"?: string,"task_id": string,"to_status": string,"to_status_name"?: string | null
                  }
                  Update: {
                    "board_id"?: string | null,"changed_at"?: string,"from_status"?: string | null,"from_status_name"?: string | null,"id"?: string,"project_id"?: string,"source"?: string,"task_id"?: string,"to_status"?: string,"to_status_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_status_changes_board_id_fkey"
      columns: ["board_id"]
isOneToOne: false
      referencedRelation: "boards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_status_changes_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_status_changes_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"task_watchers": {
                  Row: {
                    "created_at": string,"project_id": string,"task_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"project_id": string,"task_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"project_id"?: string,"task_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_watchers_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_watchers_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_watchers_task_project_fkey"
      columns: ["task_id","project_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id","project_id"]
    },{
      foreignKeyName: "task_watchers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "archived_at": string | null,"archived_by": string | null,"assignee_id": string | null,"author_id": string | null,"board_id": string,"created_at": string,"deadline": string | null,"description": string | null,"epic_color": string | null,"epic_id": string | null,"estimate": number | null,"id": string,"linked_commit_sha": string | null,"parent_id": string | null,"position": number,"priority": string | null,"project_id": string,"sprint_id": string | null,"sprint_position": number | null,"status": string,"task_key": string,"task_type": Database["public"]['Enums']["task_type"],"title": string,"has_open_blocker": boolean | null
                  }
                  ComputedFields: "has_open_blocker"
                  Insert: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"assignee_id"?: string | null,"author_id"?: string | null,"board_id": string,"created_at"?: string,"deadline"?: string | null,"description"?: string | null,"epic_color"?: string | null,"epic_id"?: string | null,"estimate"?: number | null,"id"?: string,"linked_commit_sha"?: string | null,"parent_id"?: string | null,"position"?: number,"priority"?: string | null,"project_id": string,"sprint_id"?: string | null,"sprint_position"?: number | null,"status": string,"task_key": string,"task_type"?: Database["public"]['Enums']["task_type"],"title": string
                  }
                  Update: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"assignee_id"?: string | null,"author_id"?: string | null,"board_id"?: string,"created_at"?: string,"deadline"?: string | null,"description"?: string | null,"epic_color"?: string | null,"epic_id"?: string | null,"estimate"?: number | null,"id"?: string,"linked_commit_sha"?: string | null,"parent_id"?: string | null,"position"?: number,"priority"?: string | null,"project_id"?: string,"sprint_id"?: string | null,"sprint_position"?: number | null,"status"?: string,"task_key"?: string,"task_type"?: Database["public"]['Enums']["task_type"],"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_archived_by_fkey"
      columns: ["archived_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_board_column_fkey"
      columns: ["board_id","status"]
isOneToOne: false
      referencedRelation: "board_columns"
      referencedColumns: ["board_id","id"]
    },{
      foreignKeyName: "tasks_board_id_fkey"
      columns: ["board_id"]
isOneToOne: false
      referencedRelation: "boards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_epic_id_fkey"
      columns: ["epic_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    }
                  ]
                },"team_invites": {
                  Row: {
                    "accepted_by": string | null,"claimed_by": string | null,"created_at": string,"email": string | null,"expires_at": string | null,"id": string,"invited_by": string,"kind": string,"redeem_count": number,"role": Database["public"]['Enums']["project_member_role"],"status": Database["public"]['Enums']["project_invite_status"],"team_id": string,"token": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_by"?: string | null,"claimed_by"?: string | null,"created_at"?: string,"email"?: string | null,"expires_at"?: string | null,"id"?: string,"invited_by": string,"kind"?: string,"redeem_count"?: number,"role": Database["public"]['Enums']["project_member_role"],"status"?: Database["public"]['Enums']["project_invite_status"],"team_id": string,"token"?: string,"updated_at"?: string
                  }
                  Update: {
                    "accepted_by"?: string | null,"claimed_by"?: string | null,"created_at"?: string,"email"?: string | null,"expires_at"?: string | null,"id"?: string,"invited_by"?: string,"kind"?: string,"redeem_count"?: number,"role"?: Database["public"]['Enums']["project_member_role"],"status"?: Database["public"]['Enums']["project_invite_status"],"team_id"?: string,"token"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_invites_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_invites_claimed_by_fkey"
      columns: ["claimed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_invites_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"team_members": {
                  Row: {
                    "created_at": string,"role": Database["public"]['Enums']["project_member_role"],"team_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role": Database["public"]['Enums']["project_member_role"],"team_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: Database["public"]['Enums']["project_member_role"],"team_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"owner_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"owner_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_team_invite":
{ Args: { "p_token": string }; Returns: {
              "created_at": string,
"role": Database["public"]['Enums']["project_member_role"],
"team_id": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "team_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_task_comment":
{ Args: { "p_body": string,"p_parent_id"?: string,"p_task_id": string }; Returns: string
                           },
"archive_tasks":
{ Args: { "p_task_ids": (string)[] }; Returns: number
                           },
"assert_parent_task_may_archive":
{ Args: { "p_task_id": string }; Returns: undefined
                           },
"assert_parent_task_may_delete":
{ Args: { "p_task_id": string }; Returns: undefined
                           },
"assert_parent_task_may_enter_done":
{ Args: { "p_task_id": string }; Returns: undefined
                           },
"assert_task_may_enter_done":
{ Args: { "p_task_id": string }; Returns: undefined
                           },
"assert_task_not_archived":
{ Args: { "task_uuid": string }; Returns: undefined
                           },
"assign_tasks_to_sprint":
{ Args: { "p_updates": Json }; Returns: undefined
                           },
"before_user_created_hook":
{ Args: { "hook_event": Json }; Returns: Json
                           },
"blocks_link_would_cycle":
{ Args: { "p_source_task_id": string,"p_target_task_id": string }; Returns: boolean
                           },
"can_create_project":
{ Args: { "team_uuid": string }; Returns: boolean
                           },
"can_create_tasks":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"can_delete_tasks":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"can_delete_team":
{ Args: { "team_uuid": string }; Returns: boolean
                           },
"can_edit_tasks":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"can_manage_board":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"can_manage_members":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"can_manage_project_settings":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"can_manage_task_watcher":
{ Args: { "p_project_id": string,"p_target_user_id": string }; Returns: boolean
                           },
"can_manage_team_members":
{ Args: { "team_uuid": string }; Returns: boolean
                           },
"can_view_project":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"cancel_sprint":
{ Args: { "p_sprint_id": string }; Returns: {
              "board_id": string,
"canceled_at": string | null,
"closed_at": string | null,
"committed_task_ids": (string)[],
"completed_task_ids": (string)[],
"created_at": string,
"created_by": string | null,
"ends_on": string | null,
"goal": string | null,
"id": string,
"name": string,
"project_id": string,
"started_at": string | null,
"starts_on": string | null,
"state": string
            }
                          SetofOptions: {
        from: "*"
        to: "sprints"
        isOneToOne: true
        isSetofReturn: false
      } },
"change_task_status":
{ Args: { "p_column_id": string,"p_task_id": string }; Returns: undefined
                           },
"claim_team_invite":
{ Args: { "p_token": string }; Returns: {
              "accepted_by": string | null,
"claimed_by": string | null,
"created_at": string,
"email": string | null,
"expires_at": string | null,
"id": string,
"invited_by": string,
"kind": string,
"redeem_count": number,
"role": Database["public"]['Enums']["project_member_role"],
"status": Database["public"]['Enums']["project_invite_status"],
"team_id": string,
"token": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "team_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"cleanup_notifications_for_user":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"clear_task_parent":
{ Args: { "p_task_id": string }; Returns: undefined
                           },
"close_sprint":
{ Args: { "p_carryover_by_task_id"?: Json,"p_completed_task_ids": (string)[],"p_sprint_id": string }; Returns: {
              "board_id": string,
"canceled_at": string | null,
"closed_at": string | null,
"committed_task_ids": (string)[],
"completed_task_ids": (string)[],
"created_at": string,
"created_by": string | null,
"ends_on": string | null,
"goal": string | null,
"id": string,
"name": string,
"project_id": string,
"started_at": string | null,
"starts_on": string | null,
"state": string
            }
                          SetofOptions: {
        from: "*"
        to: "sprints"
        isOneToOne: true
        isSetofReturn: false
      } },
"confirm_team_invite":
{ Args: { "p_invite_id": string,"p_user_id": string }; Returns: {
              "created_at": string,
"role": Database["public"]['Enums']["project_member_role"],
"team_id": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "team_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"consume_edge_rate_limit":
{ Args: { "p_bucket": string,"p_limit": number,"p_window_seconds": number }; Returns: {
              "allowed": boolean,"retry_after_sec": number
            }[]
                           },
"create_board_with_columns":
{ Args: { "p_base_branch": string,"p_is_development"?: boolean,"p_name": string,"p_project_id": string }; Returns: {
              "allowed_head_patterns": (string)[],
"auto_assign_to_creator": boolean,
"created_at": string,
"default_task_type": Database["public"]['Enums']["task_type"],
"id": string,
"is_development": boolean,
"merge_target_column_id": string | null,
"merge_target_mode": string,
"name": string,
"position": number,
"project_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "boards"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_project_with_repositories":
{ Args: { "p_description"?: string,"p_is_private"?: boolean,"p_name": string,"p_repositories"?: Json,"p_slug": string,"p_team_id": string }; Returns: string
                           },
"create_subtask":
{ Args: { "p_parent_id": string,"p_sprint_id"?: string,"p_task_type"?: Database["public"]['Enums']["task_type"],"p_title": string }; Returns: string
                           },
"create_task":
{ Args: { "p_board_id": string,"p_options"?: Json,"p_title": string }; Returns: string
                           },
"create_task_link":
{ Args: { "p_kind": string,"p_source_task_id": string,"p_target_task_id": string }; Returns: string
                           },
"custom_access_token_hook":
{ Args: { "hook_event": Json }; Returns: Json
                           },
"delete_board_column":
{ Args: { "p_board_id": string,"p_column_id": string,"p_move_tasks_to"?: string }; Returns: number
                           },
"delete_task_link":
{ Args: { "p_link_id": string }; Returns: undefined
                           },
"ensure_project_description_field":
{ Args: { "p_project_id": string }; Returns: undefined
                           },
"extract_mentionee_ids":
{ Args: { "p_html": string }; Returns: (string)[]
                           },
"fan_out_task_mentions":
{ Args: { "p_comment_id"?: string,"p_mentionee_ids": (string)[],"p_source": string,"p_task_id": string }; Returns: undefined
                           },
"fan_out_task_notifications":
{ Args: { "p_events": Json,"p_task_id": string }; Returns: undefined
                           },
"get_board_flow_history":
{ Args: { "p_board_id": string,"p_since": string }; Returns: Json
                           },
"get_team_invite_by_token":
{ Args: { "p_token": string }; Returns: {
              "claimed_by_me": boolean,"email_matches": boolean,"expires_at": string,"id": string,"is_claimed": boolean,"kind": string,"role": Database["public"]['Enums']["project_member_role"],"status": Database["public"]['Enums']["project_invite_status"],"team_id": string,"team_name": string
            }[]
                           },
"has_open_blocker":
{ Args: { "p_task": Omit<Database["public"]['Tables']["tasks"]['Row'], Database["public"]['Tables']["tasks"]['ComputedFields']> }; Returns: boolean
                           },
"has_project_role":
{ Args: { "allowed": (Database["public"]['Enums']["project_member_role"])[],"project_uuid": string }; Returns: boolean
                           },
"has_team_role":
{ Args: { "allowed": (Database["public"]['Enums']["project_member_role"])[],"team_uuid": string }; Returns: boolean
                           },
"is_parent_task_sprint":
{ Args: { "p_parent_id": string,"p_sprint_id": string }; Returns: boolean
                           },
"is_project_member":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"is_project_owner":
{ Args: { "project_uuid": string }; Returns: boolean
                           },
"is_project_participant":
{ Args: { "p_project_id": string,"p_user_id": string }; Returns: boolean
                           },
"is_team_member":
{ Args: { "team_uuid": string }; Returns: boolean
                           },
"is_team_owner":
{ Args: { "team_uuid": string }; Returns: boolean
                           },
"is_trusted_system_call":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"list_comment_plain_text":
{ Args: { "p_body": string }; Returns: string
                           },
"list_comment_snippet":
{ Args: { "p_hit": number,"p_text": string }; Returns: string
                           },
"list_notifications_for_recipient":
{ Args: { "p_extra_patterns"?: (string)[],"p_limit"?: number,"p_matched_kinds"?: (string)[],"p_offset"?: number,"p_project_id"?: string,"p_q"?: string }; Returns: {
              "actor_avatar_url": string,"actor_first_name": string,"actor_id": string,"actor_last_name": string,"actor_username": string,"created_at": string,"id": string,"kind": string,"metadata": Json,"project_id": string,"read_at": string,"recipient_id": string,"task_id": string,"task_key": string,"task_title": string
            }[]
                           },
"list_project_move_targets":
{ Args: { "p_project_id": string }; Returns: {
              "leaving_user_ids": (string)[],"new_slug": string,"project_count": number,"taken_repositories": (string)[],"team_id": string,"team_name": string
            }[]
                           },
"list_query_tasks":
{ Args: { "p_comment_task_ids"?: (string)[],"p_conditions"?: Json,"p_descending"?: boolean,"p_limit"?: number,"p_offset"?: number,"p_project_id": string,"p_search_comments"?: boolean,"p_sort"?: string,"p_text"?: string,"p_today"?: string,"p_where"?: Json }; Returns: {
              "archived_at": string,"assignee_avatar_url": string,"assignee_id": string,"assignee_name": string,"author_id": string,"author_name": string,"board_id": string,"board_name": string,"column_name": string,"comment_author_name": string,"comment_created_at": string,"comment_id": string,"comment_snippet": string,"comment_task_ids": (string)[],"created_at": string,"deadline": string,"epic_color": string,"epic_id": string,"epic_key": string,"epic_title": string,"estimate": number,"has_open_blocker": boolean,"has_pr": boolean,"id": string,"is_done": boolean,"label_ids": (string)[],"parent_id": string,"parent_key": string,"pr_merged": boolean,"priority": string,"sprint_id": string,"sprint_name": string,"status": string,"task_key": string,"task_type": string,"title": string,"total_count": number,"updated_at": string
            }[]
                           },
"list_where_sql":
{ Args: { "p_depth"?: number,"p_node": Json }; Returns: string
                           },
"lock_board_for_guard":
{ Args: { "p_board_id": string }; Returns: undefined
                           },
"lock_board_for_task":
{ Args: { "p_board_id": string }; Returns: undefined
                           },
"lock_project_for_guard":
{ Args: { "p_project_id": string }; Returns: undefined
                           },
"lock_sprint_for_task_membership":
{ Args: { "p_sprint_id": string }; Returns: undefined
                           },
"log_mcp_action":
{ Args: { "p_client_id"?: string,"p_error_code"?: string,"p_resource_id"?: string,"p_resource_type"?: string,"p_success"?: boolean,"p_tool_name": string }; Returns: undefined
                           },
"mark_notifications_read":
{ Args: { "p_notification_ids": (string)[] }; Returns: undefined
                           },
"mark_notifications_read_in_scope":
{ Args: { "p_project_id"?: string }; Returns: undefined
                           },
"move_project_label":
{ Args: { "p_label_id": string,"p_target_project_id": string }; Returns: undefined
                           },
"move_project_to_team":
{ Args: { "p_project_id": string,"p_target_team_id": string }; Returns: undefined
                           },
"move_task_tree_to_board":
{ Args: { "p_subtasks"?: Json,"p_target_board_id": string,"p_target_sprint_id"?: string,"p_target_status": string,"p_task_id": string }; Returns: undefined
                           },
"notification_always_on_kinds":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"notification_column_search_text":
{ Args: { "p_kind": string,"p_metadata": Json }; Returns: string
                           },
"notification_kind_search_text":
{ Args: { "p_kind": string }; Returns: string
                           },
"notification_search_document":
{ Args: { "p_kind": string,"p_metadata": Json,"p_project_name": string,"p_task_key": string,"p_task_title": string }; Returns: string
                           },
"notification_search_vector":
{ Args: { "p_text": string }; Returns: unknown
                           },
"notification_watcher_kinds":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"parent_board_column":
{ Args: { "p_parent_board_id": string,"p_source_board_id": string,"p_source_column_id": string }; Returns: string
                           },
"persist_task_moves":
{ Args: { "p_board_id": string,"p_updates": Json }; Returns: undefined
                           },
"project_epics":
{ Args: { "p_project_id": string }; Returns: {
              "archived_at": string,"board_id": string,"created_at": string,"done_count": number,"epic_color": string,"id": string,"is_done": boolean,"points_done": number,"points_total": number,"status": string,"task_count": number,"task_key": string,"title": string,"unestimated_count": number
            }[]
                           },
"project_member_role_of":
{ Args: { "project_uuid": string }; Returns: Database["public"]['Enums']["project_member_role"]
                           },
"project_move_free_slug":
{ Args: { "p_slug": string,"p_team_id": string }; Returns: string
                           },
"project_move_leaving_people":
{ Args: { "p_source_team_id": string,"p_target_team_id": string }; Returns: (string)[]
                           },
"project_move_taken_repositories":
{ Args: { "p_project_id": string,"p_team_id": string }; Returns: (string)[]
                           },
"project_repositories_cap":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"project_team_id":
{ Args: { "project_uuid": string }; Returns: string
                           },
"record_task_activity":
{ Args: { "p_changes": Json,"p_task_id": string }; Returns: undefined
                           },
"reorder_board_columns":
{ Args: { "p_board_id": string,"p_column_ids": (string)[] }; Returns: undefined
                           },
"replace_task_labels":
{ Args: { "p_label_ids": (string)[],"p_task_id": string }; Returns: undefined
                           },
"saved_filter_query_is_valid":
{ Args: { "p_query": Json }; Returns: boolean
                           },
"saved_filters_cap":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"set_board_done_column":
{ Args: { "p_board_id": string,"p_column_id": string }; Returns: undefined
                           },
"set_task_parent":
{ Args: { "p_child_id": string,"p_parent_id": string }; Returns: undefined
                           },
"start_sprint":
{ Args: { "p_ends_on": string,"p_sprint_id": string,"p_starts_on": string }; Returns: {
              "board_id": string,
"canceled_at": string | null,
"closed_at": string | null,
"committed_task_ids": (string)[],
"completed_task_ids": (string)[],
"created_at": string,
"created_by": string | null,
"ends_on": string | null,
"goal": string | null,
"id": string,
"name": string,
"project_id": string,
"started_at": string | null,
"starts_on": string | null,
"state": string
            }
                          SetofOptions: {
        from: "*"
        to: "sprints"
        isOneToOne: true
        isSetofReturn: false
      } },
"task_change_source":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"task_is_archived":
{ Args: { "task_uuid": string }; Returns: boolean
                           },
"task_label_names":
{ Args: { "p_task_id": string }; Returns: (string)[]
                           },
"task_media_orphan_paths":
{ Args: { "p_limit"?: number }; Returns: {
              "name": string
            }[]
                           },
"task_media_path_task_id":
{ Args: { "object_name": string }; Returns: string
                           },
"task_person_reference":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"task_status_reference":
{ Args: { "p_board_id": string,"p_status": string }; Returns: Json
                           },
"team_member_role_of":
{ Args: { "team_uuid": string }; Returns: Database["public"]['Enums']["project_member_role"]
                           },
"team_memberships_cap":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"team_projects_cap":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"teams_owned_cap":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"transfer_team_ownership":
{ Args: { "p_new_owner_id": string,"p_team_id": string }; Returns: {
              "created_at": string,
"id": string,
"name": string,
"owner_id": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_task_details":
{ Args: { "p_label_ids"?: (string)[],"p_patch"?: Json,"p_task_id": string }; Returns: undefined
                           },
"verified_github_repository":
{ Args: { "p_github_repo_id": number }; Returns: {
              "github_default_branch": string,"github_full_name": string,"github_html_url": string,"is_private": boolean
            }[]
                           },
"viewable_project_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"viewable_team_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           }
          }
          Enums: {
            "project_invite_status": "pending"|"accepted"|"expired"|"revoked","project_member_role": "admin"|"manager"|"contributor"|"viewer","task_type": "epic"|"task"|"bug"|"story"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "project_invite_status": ["pending", "accepted", "expired", "revoked"],"project_member_role": ["admin", "manager", "contributor", "viewer"],"task_type": ["epic", "task", "bug", "story"]
          }
        }
} as const
