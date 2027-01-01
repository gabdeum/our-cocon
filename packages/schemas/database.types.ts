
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
            "activity": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"entry_key": string | null,"family_id": string,"id": string,"payload": NonNullable<Json>,"seq": number,"source": string,"target_id": string | null,"target_kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"entry_key"?: never,"family_id": string,"id"?: string,"payload"?: NonNullable<Json>,"seq"?: never,"source"?: string,"target_id"?: string | null,"target_kind": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"entry_key"?: never,"family_id"?: string,"id"?: string,"payload"?: NonNullable<Json>,"seq"?: never,"source"?: string,"target_id"?: string | null,"target_kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_permissions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"events": boolean,"family_id": string,"groceries": boolean,"id": string,"lists": boolean,"recipes_delete": boolean,"recipes_edit": boolean,"reminders": boolean,"source": string,"updated_at": string,"updated_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"events"?: boolean,"family_id": string,"groceries"?: boolean,"id"?: string,"lists"?: boolean,"recipes_delete"?: boolean,"recipes_edit"?: boolean,"reminders"?: boolean,"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"events"?: boolean,"family_id"?: string,"groceries"?: boolean,"id"?: string,"lists"?: boolean,"recipes_delete"?: boolean,"recipes_edit"?: boolean,"reminders"?: boolean,"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_permissions_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_permissions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["user_id"]
    }
                  ]
                },"app_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"apple_revocations": {
                  Row: {
                    "attempts": number,"created_at": string,"id": number,"refresh_token": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"id"?: never,"refresh_token": string,"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"id"?: never,"refresh_token"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"apple_tokens": {
                  Row: {
                    "refresh_token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "refresh_token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "refresh_token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"assistant_use": {
                  Row: {
                    "client_id": string,"last_used_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"last_used_at"?: string,"user_id": string
                  }
                  Update: {
                    "client_id"?: string,"last_used_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"blocked_words": {
                  Row: {
                    "language": string,"word": string
                  }
                  ComputedFields: never
                  Insert: {
                    "language": string,"word": string
                  }
                  Update: {
                    "language"?: string,"word"?: string
                  }
                  Relationships: [
                    
                  ]
                },"catalog_ingredients": {
                  Row: {
                    "aisle": Database["public"]['Enums']["aisle"],"default_size": Database["public"]['Enums']["size_word"] | null,"density_g_per_ml": number | null,"diet": (string)[],"key": string,"names": NonNullable<Json>,"noun_names": NonNullable<Json>,"noun_plural": string | null,"noun_singular": string | null,"size_large_g": number | null,"size_medium_g": number | null,"size_small_g": number | null,"synonyms": NonNullable<Json>,"updated_at": string,"whole_only": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "aisle": Database["public"]['Enums']["aisle"],"default_size"?: Database["public"]['Enums']["size_word"] | null,"density_g_per_ml"?: number | null,"diet"?: (string)[],"key": string,"names": NonNullable<Json>,"noun_names"?: NonNullable<Json>,"noun_plural"?: string | null,"noun_singular"?: string | null,"size_large_g"?: number | null,"size_medium_g"?: number | null,"size_small_g"?: number | null,"synonyms"?: NonNullable<Json>,"updated_at"?: string,"whole_only"?: boolean
                  }
                  Update: {
                    "aisle"?: Database["public"]['Enums']["aisle"],"default_size"?: Database["public"]['Enums']["size_word"] | null,"density_g_per_ml"?: number | null,"diet"?: (string)[],"key"?: string,"names"?: NonNullable<Json>,"noun_names"?: NonNullable<Json>,"noun_plural"?: string | null,"noun_singular"?: string | null,"size_large_g"?: number | null,"size_medium_g"?: number | null,"size_small_g"?: number | null,"synonyms"?: NonNullable<Json>,"updated_at"?: string,"whole_only"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"catalog_names": {
                  Row: {
                    "ingredient_key": string,"kind": string,"lang": string,"name_norm": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ingredient_key": string,"kind": string,"lang": string,"name_norm": string
                  }
                  Update: {
                    "ingredient_key"?: string,"kind"?: string,"lang"?: string,"name_norm"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "catalog_names_ingredient_key_fkey"
      columns: ["ingredient_key"]
isOneToOne: false
      referencedRelation: "catalog_ingredients"
      referencedColumns: ["key"]
    }
                  ]
                },"catalog_packs": {
                  Row: {
                    "ingredient_key": string,"label": string,"labels": NonNullable<Json>,"loose": boolean,"position": number,"profile": Database["public"]['Enums']["store_profile"],"size": number,"unit": Database["public"]['Enums']["unit"]
                  }
                  ComputedFields: never
                  Insert: {
                    "ingredient_key": string,"label": string,"labels"?: NonNullable<Json>,"loose": boolean,"position": number,"profile": Database["public"]['Enums']["store_profile"],"size": number,"unit": Database["public"]['Enums']["unit"]
                  }
                  Update: {
                    "ingredient_key"?: string,"label"?: string,"labels"?: NonNullable<Json>,"loose"?: boolean,"position"?: number,"profile"?: Database["public"]['Enums']["store_profile"],"size"?: number,"unit"?: Database["public"]['Enums']["unit"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "catalog_packs_ingredient_key_fkey"
      columns: ["ingredient_key"]
isOneToOne: false
      referencedRelation: "catalog_ingredients"
      referencedColumns: ["key"]
    }
                  ]
                },"contact_attempts": {
                  Row: {
                    "created_at": string,"id": number,"ip": string | null,"who": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"ip"?: string | null,"who": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"ip"?: string | null,"who"?: string
                  }
                  Relationships: [
                    
                  ]
                },"cook_sessions": {
                  Row: {
                    "cancel_reason": string | null,"created_at": string,"created_by": string | null,"current_step": number,"family_id": string,"finished_at": string | null,"finished_by": string | null,"id": string,"last_active_at": string,"recipe_id": string,"servings": number,"source": string,"started_at": string,"started_by": string | null,"status": string,"updated_at": string,"updated_by": string | null,"variant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_step"?: number,"family_id": string,"finished_at"?: string | null,"finished_by"?: string | null,"id"?: string,"last_active_at"?: string,"recipe_id": string,"servings": number,"source"?: string,"started_at"?: string,"started_by"?: string | null,"status"?: string,"updated_at"?: string,"updated_by"?: string | null,"variant_id"?: string | null
                  }
                  Update: {
                    "cancel_reason"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_step"?: number,"family_id"?: string,"finished_at"?: string | null,"finished_by"?: string | null,"id"?: string,"last_active_at"?: string,"recipe_id"?: string,"servings"?: number,"source"?: string,"started_at"?: string,"started_by"?: string | null,"status"?: string,"updated_at"?: string,"updated_by"?: string | null,"variant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cook_sessions_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cook_sessions_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "cook_sessions_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "recipe_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"event_exceptions": {
                  Row: {
                    "cancelled": boolean,"created_at": string,"created_by": string | null,"event_id": string,"family_id": string,"id": string,"occurrence_date": string,"override": Json | null,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled"?: boolean,"created_at"?: string,"created_by"?: string | null,"event_id": string,"family_id": string,"id"?: string,"occurrence_date": string,"override"?: Json | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "cancelled"?: boolean,"created_at"?: string,"created_by"?: string | null,"event_id"?: string,"family_id"?: string,"id"?: string,"occurrence_date"?: string,"override"?: Json | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_exceptions_event_id_family_id_fkey"
      columns: ["event_id","family_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "event_exceptions_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"event_ics_tickets": {
                  Row: {
                    "created_at": string,"expires_at": string,"family_id": string,"id": string,"payload": NonNullable<Json>,"source": string,"ticket_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string,"family_id": string,"id"?: string,"payload": NonNullable<Json>,"source": string,"ticket_hash": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"family_id"?: string,"id"?: string,"payload"?: NonNullable<Json>,"source"?: string,"ticket_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_ics_tickets_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"event_members": {
                  Row: {
                    "created_at": string,"created_by": string | null,"event_id": string,"family_id": string,"id": string,"member_id": string | null,"removed_name": string | null,"source": string,"updated_at": string,"updated_by": string | null,"who": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"event_id": string,"family_id": string,"id"?: string,"member_id"?: string | null,"removed_name"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"who": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string,"family_id"?: string,"id"?: string,"member_id"?: string | null,"removed_name"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"who"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_members_event_id_family_id_fkey"
      columns: ["event_id","family_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "event_members_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_members_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"event_share_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"event_id": string,"family_id": string,"id": string,"occurrence_date": string,"source": string,"stopped_at": string | null,"stopped_by": string | null,"stopped_source": string | null,"token": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"event_id": string,"family_id": string,"id"?: string,"occurrence_date": string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string,"family_id"?: string,"id"?: string,"occurrence_date"?: string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_share_links_event_id_family_id_fkey"
      columns: ["event_id","family_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "event_share_links_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"event_surprise": {
                  Row: {
                    "cover_note": string | null,"cover_title": string,"created_at": string,"created_by": string | null,"event_id": string,"family_id": string,"hidden_from": (string)[],"id": string,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cover_note"?: string | null,"cover_title": string,"created_at"?: string,"created_by"?: string | null,"event_id": string,"family_id": string,"hidden_from": (string)[],"id"?: string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "cover_note"?: string | null,"cover_title"?: string,"created_at"?: string,"created_by"?: string | null,"event_id"?: string,"family_id"?: string,"hidden_from"?: (string)[],"id"?: string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_surprise_event_id_family_id_fkey"
      columns: ["event_id","family_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "event_surprise_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "category": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"end_time": string | null,"ends_on": string,"family_id": string,"id": string,"location": string | null,"notes": string | null,"recurrence": Json | null,"reminder": string,"responsible_member_id": string | null,"slots": (string)[],"source": string,"start_time": string | null,"starts_on": string,"time_type": string,"title": string,"updated_at": string,"updated_by": string | null,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"end_time"?: string | null,"ends_on": string,"family_id": string,"id"?: string,"location"?: string | null,"notes"?: string | null,"recurrence"?: Json | null,"reminder"?: string,"responsible_member_id"?: string | null,"slots"?: (string)[],"source"?: string,"start_time"?: string | null,"starts_on": string,"time_type": string,"title": string,"updated_at"?: string,"updated_by"?: string | null,"visibility"?: string
                  }
                  Update: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"end_time"?: string | null,"ends_on"?: string,"family_id"?: string,"id"?: string,"location"?: string | null,"notes"?: string | null,"recurrence"?: Json | null,"reminder"?: string,"responsible_member_id"?: string | null,"slots"?: (string)[],"source"?: string,"start_time"?: string | null,"starts_on"?: string,"time_type"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_responsible_member_id_family_id_fkey"
      columns: ["responsible_member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"families": {
                  Row: {
                    "complimentary_until": string | null,"created_at": string,"created_by": string | null,"founders_invite_dismissals": number,"founders_joined_at": string | null,"founders_left_at": string | null,"free_from": string,"id": string,"name": string,"owner_id": string,"source": string,"trial_reminder_sent_at": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "complimentary_until"?: string | null,"created_at"?: string,"created_by"?: string | null,"founders_invite_dismissals"?: number,"founders_joined_at"?: string | null,"founders_left_at"?: string | null,"free_from"?: string,"id"?: string,"name": string,"owner_id": string,"source"?: string,"trial_reminder_sent_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "complimentary_until"?: string | null,"created_at"?: string,"created_by"?: string | null,"founders_invite_dismissals"?: number,"founders_joined_at"?: string | null,"founders_left_at"?: string | null,"free_from"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"source"?: string,"trial_reminder_sent_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"family_calendar_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"home_time_zone": string | null,"id": string,"slot_times": Json | null,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"home_time_zone"?: string | null,"id"?: string,"slot_times"?: Json | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"home_time_zone"?: string | null,"id"?: string,"slot_times"?: Json | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "family_calendar_settings_family_id_fkey"
      columns: ["family_id"]
isOneToOne: true
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"family_ingredients": {
                  Row: {
                    "aisle": Database["public"]['Enums']["aisle"] | null,"catalog_key": string | null,"created_at": string,"created_by": string | null,"custom_name": string | null,"family_id": string,"id": string,"name_norm": string | null,"packs": Json | null,"size_large_g": number | null,"size_medium_g": number | null,"size_small_g": number | null,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aisle"?: Database["public"]['Enums']["aisle"] | null,"catalog_key"?: string | null,"created_at"?: string,"created_by"?: string | null,"custom_name"?: string | null,"family_id": string,"id"?: string,"name_norm"?: string | null,"packs"?: Json | null,"size_large_g"?: number | null,"size_medium_g"?: number | null,"size_small_g"?: number | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "aisle"?: Database["public"]['Enums']["aisle"] | null,"catalog_key"?: string | null,"created_at"?: string,"created_by"?: string | null,"custom_name"?: string | null,"family_id"?: string,"id"?: string,"name_norm"?: string | null,"packs"?: Json | null,"size_large_g"?: number | null,"size_medium_g"?: number | null,"size_small_g"?: number | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "family_ingredients_catalog_key_fkey"
      columns: ["catalog_key"]
isOneToOne: false
      referencedRelation: "catalog_ingredients"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "family_ingredients_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"family_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"has_scale": boolean,"has_thermometer": boolean,"id": string,"keep_awake": boolean,"round_to_packs": boolean,"source": string,"store_profile": Database["public"]['Enums']["store_profile"],"units": Database["public"]['Enums']["unit_system"],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"has_scale"?: boolean,"has_thermometer"?: boolean,"id"?: string,"keep_awake"?: boolean,"round_to_packs"?: boolean,"source"?: string,"store_profile"?: Database["public"]['Enums']["store_profile"],"units"?: Database["public"]['Enums']["unit_system"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"has_scale"?: boolean,"has_thermometer"?: boolean,"id"?: string,"keep_awake"?: boolean,"round_to_packs"?: boolean,"source"?: string,"store_profile"?: Database["public"]['Enums']["store_profile"],"units"?: Database["public"]['Enums']["unit_system"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "family_settings_family_id_fkey"
      columns: ["family_id"]
isOneToOne: true
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"family_subscriptions": {
                  Row: {
                    "created_at": string,"environment": string,"expires_at": string | null,"family_id": string,"id": string,"original_transaction_id": string,"product_id": string,"signed_at": string | null,"status": string,"subscriber_user_id": string | null,"updated_at": string,"_subscription_counts": boolean | null
                  }
                  ComputedFields: "_subscription_counts"
                  Insert: {
                    "created_at"?: string,"environment": string,"expires_at"?: string | null,"family_id": string,"id"?: string,"original_transaction_id": string,"product_id": string,"signed_at"?: string | null,"status": string,"subscriber_user_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"environment"?: string,"expires_at"?: string | null,"family_id"?: string,"id"?: string,"original_transaction_id"?: string,"product_id"?: string,"signed_at"?: string | null,"status"?: string,"subscriber_user_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "family_subscriptions_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"feature_usage_days": {
                  Row: {
                    "day": string,"family_id": string,"feature": Database["public"]['Enums']["usage_feature"],"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"family_id": string,"feature": Database["public"]['Enums']["usage_feature"],"member_id": string
                  }
                  Update: {
                    "day"?: string,"family_id"?: string,"feature"?: Database["public"]['Enums']["usage_feature"],"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feature_usage_days_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feature_usage_days_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"feature_usage_features": {
                  Row: {
                    "family_id": string,"feature": Database["public"]['Enums']["usage_feature"],"first_day": string,"last_day": string
                  }
                  ComputedFields: never
                  Insert: {
                    "family_id": string,"feature": Database["public"]['Enums']["usage_feature"],"first_day": string,"last_day": string
                  }
                  Update: {
                    "family_id"?: string,"feature"?: Database["public"]['Enums']["usage_feature"],"first_day"?: string,"last_day"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feature_usage_features_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"founders_places": {
                  Row: {
                    "family_id": string,"joined_at": string,"taken_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "family_id": string,"joined_at"?: string,"taken_by"?: string | null
                  }
                  Update: {
                    "family_id"?: string,"joined_at"?: string,"taken_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"free_plan_changes": {
                  Row: {
                    "admin_id": string | null,"created_at": string,"family_id": string | null,"id": string,"until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_id"?: string | null,"created_at"?: string,"family_id"?: string | null,"id"?: string,"until"?: string | null
                  }
                  Update: {
                    "admin_id"?: string | null,"created_at"?: string,"family_id"?: string | null,"id"?: string,"until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "free_plan_changes_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_chip_ins": {
                  Row: {
                    "amount_cents": number,"created_at": string,"created_by": string | null,"currency": string,"family_id": string,"gift_id": string,"guest_contact": string | null,"guest_key": string,"guest_name": string | null,"id": string,"list_id": string,"message": string | null,"removed_at": string | null,"source": string,"updated_at": string,"updated_by": string | null,"way_app": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"created_by"?: string | null,"currency": string,"family_id": string,"gift_id": string,"guest_contact"?: string | null,"guest_key": string,"guest_name"?: string | null,"id"?: string,"list_id": string,"message"?: string | null,"removed_at"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"way_app": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"family_id"?: string,"gift_id"?: string,"guest_contact"?: string | null,"guest_key"?: string,"guest_name"?: string | null,"id"?: string,"list_id"?: string,"message"?: string | null,"removed_at"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"way_app"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_chip_ins_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gift_chip_ins_gift_id_list_id_family_id_fkey"
      columns: ["gift_id","list_id","family_id"]
isOneToOne: false
      referencedRelation: "gifts"
      referencedColumns: ["id","list_id","family_id"]
    }
                  ]
                },"gift_claims": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"gift_id": string,"guest_contact": string | null,"guest_key": string,"guest_name": string | null,"held_until": string | null,"id": string,"kind": string,"list_id": string,"message": string | null,"released_at": string | null,"released_reason": string | null,"source": string,"status": string,"tracking": string | null,"updated_at": string,"updated_by": string | null,"_gift_claim_active": boolean | null
                  }
                  ComputedFields: "_gift_claim_active"
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"gift_id": string,"guest_contact"?: string | null,"guest_key": string,"guest_name"?: string | null,"held_until"?: string | null,"id"?: string,"kind"?: string,"list_id": string,"message"?: string | null,"released_at"?: string | null,"released_reason"?: string | null,"source"?: string,"status"?: string,"tracking"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"gift_id"?: string,"guest_contact"?: string | null,"guest_key"?: string,"guest_name"?: string | null,"held_until"?: string | null,"id"?: string,"kind"?: string,"list_id"?: string,"message"?: string | null,"released_at"?: string | null,"released_reason"?: string | null,"source"?: string,"status"?: string,"tracking"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_claims_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gift_claims_gift_id_list_id_family_id_fkey"
      columns: ["gift_id","list_id","family_id"]
isOneToOne: false
      referencedRelation: "gifts"
      referencedColumns: ["id","list_id","family_id"]
    }
                  ]
                },"gift_guest_writes": {
                  Row: {
                    "chip_ins": number,"claims": number,"guest_key": string,"link_id": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chip_ins"?: number,"claims"?: number,"guest_key": string,"link_id": string,"window_start"?: string
                  }
                  Update: {
                    "chip_ins"?: number,"claims"?: number,"guest_key"?: string,"link_id"?: string,"window_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_guest_writes_link_id_fkey"
      columns: ["link_id"]
isOneToOne: false
      referencedRelation: "list_share_links"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_preview_calls": {
                  Row: {
                    "pages": number,"photos": number,"user_id": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "pages"?: number,"photos"?: number,"user_id": string,"window_start"?: string
                  }
                  Update: {
                    "pages"?: number,"photos"?: number,"user_id"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"gifts": {
                  Row: {
                    "chip_in": boolean,"created_at": string,"created_by": string | null,"currency": string | null,"deleted_at": string | null,"deleted_by": string | null,"family_id": string,"id": string,"list_id": string,"most_wanted": boolean,"name": string,"new_at": string | null,"note": string,"photo_path": string | null,"position": number,"price_cents": number | null,"shop_name": string | null,"shop_url": string | null,"source": string,"tags": (string)[],"updated_at": string,"updated_by": string | null,"_gift_state": Json | null
                  }
                  ComputedFields: "_gift_state"
                  Insert: {
                    "chip_in"?: boolean,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"family_id": string,"id"?: string,"list_id": string,"most_wanted"?: boolean,"name": string,"new_at"?: string | null,"note"?: string,"photo_path"?: string | null,"position"?: number,"price_cents"?: number | null,"shop_name"?: string | null,"shop_url"?: string | null,"source"?: string,"tags"?: (string)[],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "chip_in"?: boolean,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"family_id"?: string,"id"?: string,"list_id"?: string,"most_wanted"?: boolean,"name"?: string,"new_at"?: string | null,"note"?: string,"photo_path"?: string | null,"position"?: number,"price_cents"?: number | null,"shop_name"?: string | null,"shop_url"?: string | null,"source"?: string,"tags"?: (string)[],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gifts_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gifts_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"grocery_items": {
                  Row: {
                    "aisle": Database["public"]['Enums']["aisle"] | null,"catalog_key": string | null,"checked": boolean,"checked_at": string | null,"checked_by": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"deleted_share_link_id": string | null,"family_id": string,"from_recipe": boolean,"id": string,"name": string,"quantity": number | null,"recipe_detail": string | null,"recipe_id": string | null,"share_link_id": string | null,"source": string,"unit": Database["public"]['Enums']["unit"] | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aisle"?: Database["public"]['Enums']["aisle"] | null,"catalog_key"?: string | null,"checked"?: boolean,"checked_at"?: string | null,"checked_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"deleted_share_link_id"?: string | null,"family_id": string,"from_recipe"?: boolean,"id"?: string,"name": string,"quantity"?: number | null,"recipe_detail"?: string | null,"recipe_id"?: string | null,"share_link_id"?: string | null,"source"?: string,"unit"?: Database["public"]['Enums']["unit"] | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "aisle"?: Database["public"]['Enums']["aisle"] | null,"catalog_key"?: string | null,"checked"?: boolean,"checked_at"?: string | null,"checked_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"deleted_share_link_id"?: string | null,"family_id"?: string,"from_recipe"?: boolean,"id"?: string,"name"?: string,"quantity"?: number | null,"recipe_detail"?: string | null,"recipe_id"?: string | null,"share_link_id"?: string | null,"source"?: string,"unit"?: Database["public"]['Enums']["unit"] | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "grocery_items_catalog_key_fkey"
      columns: ["catalog_key"]
isOneToOne: false
      referencedRelation: "catalog_ingredients"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "grocery_items_deleted_share_link_id_fkey"
      columns: ["deleted_share_link_id"]
isOneToOne: false
      referencedRelation: "grocery_share_links"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "grocery_items_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "grocery_items_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "grocery_items_share_link_id_fkey"
      columns: ["share_link_id"]
isOneToOne: false
      referencedRelation: "grocery_share_links"
      referencedColumns: ["id"]
    }
                  ]
                },"grocery_recipes": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"recipe_id": string,"servings": number,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"recipe_id": string,"servings": number,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"recipe_id"?: string,"servings"?: number,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "grocery_recipes_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "grocery_recipes_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"grocery_share_links": {
                  Row: {
                    "can_edit": boolean,"created_at": string,"created_by": string | null,"duration": string,"expires_at": string | null,"family_id": string,"id": string,"source": string,"stopped_at": string | null,"stopped_by": string | null,"stopped_source": string | null,"token": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "can_edit"?: boolean,"created_at"?: string,"created_by"?: string | null,"duration"?: string,"expires_at"?: string | null,"family_id": string,"id"?: string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "can_edit"?: boolean,"created_at"?: string,"created_by"?: string | null,"duration"?: string,"expires_at"?: string | null,"family_id"?: string,"id"?: string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "grocery_share_links_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"hidden_makers": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"maker_family_id": string,"unfollowed": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"maker_family_id": string,"unfollowed"?: (string)[]
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"maker_family_id"?: string,"unfollowed"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "hidden_makers_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hidden_makers_maker_family_id_fkey"
      columns: ["maker_family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_lookup_failures": {
                  Row: {
                    "created_at": string,"id": number,"who": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"who": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"who"?: string
                  }
                  Relationships: [
                    
                  ]
                },"invites": {
                  Row: {
                    "code": string | null,"created_at": string,"created_by": string,"expires_at": string,"family_id": string,"id": string,"member_id": string | null,"revoked_at": string | null,"revoked_by": string | null,"shared": boolean,"source": string,"token": string | null,"token_hash": string,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"created_at"?: string,"created_by": string,"expires_at"?: string,"family_id": string,"id"?: string,"member_id"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"shared"?: boolean,"source"?: string,"token"?: string | null,"token_hash": string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "code"?: string | null,"created_at"?: string,"created_by"?: string,"expires_at"?: string,"family_id"?: string,"id"?: string,"member_id"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"shared"?: boolean,"source"?: string,"token"?: string | null,"token_hash"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"joined_lists": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"guest": string,"id": string,"left_at": string | null,"link_id": string,"source": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"guest"?: string,"id"?: string,"left_at"?: string | null,"link_id": string,"source"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"guest"?: string,"id"?: string,"left_at"?: string | null,"link_id"?: string,"source"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "joined_lists_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "joined_lists_link_id_fkey"
      columns: ["link_id"]
isOneToOne: false
      referencedRelation: "list_share_links"
      referencedColumns: ["id"]
    }
                  ]
                },"list_guest_edits": {
                  Row: {
                    "after": NonNullable<Json>,"before": NonNullable<Json>,"family_id": string,"guest": string,"id": string,"last_at": string,"list_id": string,"mixed": boolean,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after": NonNullable<Json>,"before": NonNullable<Json>,"family_id": string,"guest": string,"id"?: string,"last_at"?: string,"list_id": string,"mixed"?: boolean,"started_at"?: string
                  }
                  Update: {
                    "after"?: NonNullable<Json>,"before"?: NonNullable<Json>,"family_id"?: string,"guest"?: string,"id"?: string,"last_at"?: string,"list_id"?: string,"mixed"?: boolean,"started_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_guest_edits_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_guest_edits_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"list_news_sends": {
                  Row: {
                    "day": string,"family_id": string,"id": string,"list_id": string,"member_id": string,"sent_at": string,"up_to": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"family_id": string,"id"?: string,"list_id": string,"member_id": string,"sent_at"?: string,"up_to": string
                  }
                  Update: {
                    "day"?: string,"family_id"?: string,"id"?: string,"list_id"?: string,"member_id"?: string,"sent_at"?: string,"up_to"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_news_sends_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_news_sends_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "list_news_sends_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"list_news_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"enabled": boolean,"family_id": string,"id": string,"list_id": string,"member_id": string,"since": string,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"enabled": boolean,"family_id": string,"id"?: string,"list_id": string,"member_id": string,"since"?: string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"enabled"?: boolean,"family_id"?: string,"id"?: string,"list_id"?: string,"member_id"?: string,"since"?: string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_news_settings_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_news_settings_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "list_news_settings_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"list_pins": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"list_key": string,"member_id": string,"pinned_at": string | null,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"list_key": string,"member_id": string,"pinned_at"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"list_key"?: string,"member_id"?: string,"pinned_at"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_pins_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_pins_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"list_recipes": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"lent": boolean,"list_id": string,"new_at": string | null,"recipe_id": string,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"lent"?: boolean,"list_id": string,"new_at"?: string | null,"recipe_id": string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"lent"?: boolean,"list_id"?: string,"new_at"?: string | null,"recipe_id"?: string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_recipes_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_recipes_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "list_recipes_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"list_share_guests": {
                  Row: {
                    "created_at": string,"created_by": string | null,"edit_told_at": string | null,"family_id": string,"guest": string,"id": string,"link_id": string,"list_id": string,"name": string | null,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"edit_told_at"?: string | null,"family_id": string,"guest": string,"id"?: string,"link_id": string,"list_id": string,"name"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"edit_told_at"?: string | null,"family_id"?: string,"guest"?: string,"id"?: string,"link_id"?: string,"list_id"?: string,"name"?: string | null,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_share_guests_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_share_guests_link_id_family_id_fkey"
      columns: ["link_id","family_id"]
isOneToOne: false
      referencedRelation: "list_share_links"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "list_share_guests_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"list_share_links": {
                  Row: {
                    "access": string,"can_edit": boolean,"created_at": string,"created_by": string | null,"duration": string,"expires_at": string | null,"family_id": string,"id": string,"list_id": string,"source": string,"stopped_at": string | null,"stopped_by": string | null,"stopped_source": string | null,"token": string,"trip_id": string | null,"updated_at": string,"updated_by": string | null,"was_public": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "access"?: string,"can_edit"?: boolean,"created_at"?: string,"created_by"?: string | null,"duration"?: string,"expires_at"?: string | null,"family_id": string,"id"?: string,"list_id": string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token": string,"trip_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"was_public"?: boolean
                  }
                  Update: {
                    "access"?: string,"can_edit"?: boolean,"created_at"?: string,"created_by"?: string | null,"duration"?: string,"expires_at"?: string | null,"family_id"?: string,"id"?: string,"list_id"?: string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token"?: string,"trip_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"was_public"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_share_links_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_share_links_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"list_share_writes": {
                  Row: {
                    "link_id": string,"saves": number,"saves_start": string,"searches": number,"searches_start": string,"window_start": string,"writes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "link_id": string,"saves"?: number,"saves_start"?: string,"searches"?: number,"searches_start"?: string,"window_start"?: string,"writes"?: number
                  }
                  Update: {
                    "link_id"?: string,"saves"?: number,"saves_start"?: string,"searches"?: number,"searches_start"?: string,"window_start"?: string,"writes"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_share_writes_link_id_fkey"
      columns: ["link_id"]
isOneToOne: true
      referencedRelation: "list_share_links"
      referencedColumns: ["id"]
    }
                  ]
                },"list_source_cache": {
                  Row: {
                    "body": NonNullable<Json>,"fetched_at": string,"key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": NonNullable<Json>,"fetched_at"?: string,"key": string
                  }
                  Update: {
                    "body"?: NonNullable<Json>,"fetched_at"?: string,"key"?: string
                  }
                  Relationships: [
                    
                  ]
                },"list_titles": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"director": string | null,"family_id": string,"genres": (string)[],"id": string,"kind": string,"list_id": string,"new_at": string | null,"overview": string,"poster_path": string | null,"runtime_min": number | null,"seasons": number | null,"source": string,"title": string,"tmdb_id": number,"top_cast": (string)[],"trailer_youtube_key": string | null,"updated_at": string,"updated_by": string | null,"verified": boolean,"verify_failed_at": string | null,"year": number | null,"_title_details": Json | null,"_title_state": Json | null
                  }
                  ComputedFields: "_title_details" | "_title_state"
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"director"?: string | null,"family_id": string,"genres"?: (string)[],"id"?: string,"kind": string,"list_id": string,"new_at"?: string | null,"overview"?: string,"poster_path"?: string | null,"runtime_min"?: number | null,"seasons"?: number | null,"source"?: string,"title": string,"tmdb_id": number,"top_cast"?: (string)[],"trailer_youtube_key"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"verified"?: boolean,"verify_failed_at"?: string | null,"year"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"director"?: string | null,"family_id"?: string,"genres"?: (string)[],"id"?: string,"kind"?: string,"list_id"?: string,"new_at"?: string | null,"overview"?: string,"poster_path"?: string | null,"runtime_min"?: number | null,"seasons"?: number | null,"source"?: string,"title"?: string,"tmdb_id"?: number,"top_cast"?: (string)[],"trailer_youtube_key"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"verified"?: boolean,"verify_failed_at"?: string | null,"year"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_titles_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_titles_list_id_family_id_fkey"
      columns: ["list_id","family_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"lists": {
                  Row: {
                    "auto_add": boolean,"body": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"edited_at": string,"edited_by": string | null,"edited_via_link": boolean,"family_id": string,"follow_ended_at": string | null,"follows_maker": string | null,"follows_ref": string | null,"follows_source": string | null,"id": string,"name": string,"public": boolean,"public_about": string | null,"public_at": string | null,"public_blocked_at": string | null,"public_name": string | null,"settings": NonNullable<Json>,"source": string,"sync_failed_at": string | null,"synced_at": string | null,"titles_language": string,"type": string,"updated_at": string,"updated_by": string | null,"visibility": string,"_end_follow": undefined | null,"_enough_to_list": boolean | null,"_public_list_head": Json | null
                  }
                  ComputedFields: "_end_follow" | "_enough_to_list" | "_public_list_head"
                  Insert: {
                    "auto_add"?: boolean,"body"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"edited_at"?: string,"edited_by"?: string | null,"edited_via_link"?: boolean,"family_id": string,"follow_ended_at"?: string | null,"follows_maker"?: string | null,"follows_ref"?: string | null,"follows_source"?: string | null,"id"?: string,"name": string,"public"?: boolean,"public_about"?: string | null,"public_at"?: string | null,"public_blocked_at"?: string | null,"public_name"?: string | null,"settings"?: NonNullable<Json>,"source"?: string,"sync_failed_at"?: string | null,"synced_at"?: string | null,"titles_language"?: string,"type": string,"updated_at"?: string,"updated_by"?: string | null,"visibility"?: string
                  }
                  Update: {
                    "auto_add"?: boolean,"body"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"edited_at"?: string,"edited_by"?: string | null,"edited_via_link"?: boolean,"family_id"?: string,"follow_ended_at"?: string | null,"follows_maker"?: string | null,"follows_ref"?: string | null,"follows_source"?: string | null,"id"?: string,"name"?: string,"public"?: boolean,"public_about"?: string | null,"public_at"?: string | null,"public_blocked_at"?: string | null,"public_name"?: string | null,"settings"?: NonNullable<Json>,"source"?: string,"sync_failed_at"?: string | null,"synced_at"?: string | null,"titles_language"?: string,"type"?: string,"updated_at"?: string,"updated_by"?: string | null,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lists_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"member_calendar_settings": {
                  Row: {
                    "asked_time_zone": string | null,"away_time_zone": string | null,"created_at": string,"created_by": string | null,"default_reminder": string,"fade_past": boolean,"family_id": string,"id": string,"month_hint_seen": boolean,"opens_on": string,"quiet_enabled": boolean,"quiet_from": string,"quiet_to": string,"show_birthdays": boolean,"source": string,"time_format": string,"updated_at": string,"updated_by": string | null,"user_id": string,"week_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asked_time_zone"?: string | null,"away_time_zone"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_reminder"?: string,"fade_past"?: boolean,"family_id": string,"id"?: string,"month_hint_seen"?: boolean,"opens_on"?: string,"quiet_enabled"?: boolean,"quiet_from"?: string,"quiet_to"?: string,"show_birthdays"?: boolean,"source"?: string,"time_format"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string,"week_start"?: string
                  }
                  Update: {
                    "asked_time_zone"?: string | null,"away_time_zone"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_reminder"?: string,"fade_past"?: boolean,"family_id"?: string,"id"?: string,"month_hint_seen"?: boolean,"opens_on"?: string,"quiet_enabled"?: boolean,"quiet_from"?: string,"quiet_to"?: string,"show_birthdays"?: boolean,"source"?: string,"time_format"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string,"week_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_calendar_settings_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"member_list_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"edit_hint_done_at": string | null,"family_id": string,"id": string,"member_id": string,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"edit_hint_done_at"?: string | null,"family_id": string,"id"?: string,"member_id": string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"edit_hint_done_at"?: string | null,"family_id"?: string,"id"?: string,"member_id"?: string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_list_settings_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "member_list_settings_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"member_recipe_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"source": string,"units": Database["public"]['Enums']["unit_system"] | null,"updated_at": string,"updated_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"source"?: string,"units"?: Database["public"]['Enums']["unit_system"] | null,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"source"?: string,"units"?: Database["public"]['Enums']["unit_system"] | null,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_recipe_settings_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "checkin_email_opt_out": boolean,"color": Database["public"]['Enums']["member_color"],"created_at": string,"created_by": string | null,"display_name": string,"family_id": string,"id": string,"joined_at": string,"language": string,"managed_by": string | null,"onboarding_completed_at": string | null,"onboarding_step": string | null,"role": Database["public"]['Enums']["member_role"],"source": string,"updated_at": string,"updated_by": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checkin_email_opt_out"?: boolean,"color": Database["public"]['Enums']["member_color"],"created_at"?: string,"created_by"?: string | null,"display_name": string,"family_id": string,"id"?: string,"joined_at"?: string,"language"?: string,"managed_by"?: string | null,"onboarding_completed_at"?: string | null,"onboarding_step"?: string | null,"role": Database["public"]['Enums']["member_role"],"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "checkin_email_opt_out"?: boolean,"color"?: Database["public"]['Enums']["member_color"],"created_at"?: string,"created_by"?: string | null,"display_name"?: string,"family_id"?: string,"id"?: string,"joined_at"?: string,"language"?: string,"managed_by"?: string | null,"onboarding_completed_at"?: string | null,"onboarding_step"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"source"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "members_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "members_managed_by_fkey"
      columns: ["managed_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_log": {
                  Row: {
                    "device_id": string | null,"error": string | null,"family_id": string | null,"id": string,"kind": string,"member_id": string | null,"receipt_checked_at": string | null,"ref": string | null,"sent_at": string,"status": string,"ticket_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "device_id"?: string | null,"error"?: string | null,"family_id"?: string | null,"id"?: string,"kind": string,"member_id"?: string | null,"receipt_checked_at"?: string | null,"ref"?: string | null,"sent_at"?: string,"status": string,"ticket_id"?: string | null
                  }
                  Update: {
                    "device_id"?: string | null,"error"?: string | null,"family_id"?: string | null,"id"?: string,"kind"?: string,"member_id"?: string | null,"receipt_checked_at"?: string | null,"ref"?: string | null,"sent_at"?: string,"status"?: string,"ticket_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_log_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "push_devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_log_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_log_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"oauth_client_sources": {
                  Row: {
                    "client_id": string,"created_at": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"source": string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"outgoing_calendars": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"include_everyone": boolean,"include_notes": boolean,"include_others": boolean,"include_own_private": boolean,"include_secret": boolean,"include_sources": (string)[],"name": string,"owner_member_id": string,"people_member_ids": (string)[],"source": string,"token": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"include_everyone"?: boolean,"include_notes"?: boolean,"include_others"?: boolean,"include_own_private"?: boolean,"include_secret"?: boolean,"include_sources"?: (string)[],"name": string,"owner_member_id": string,"people_member_ids"?: (string)[],"source"?: string,"token": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"include_everyone"?: boolean,"include_notes"?: boolean,"include_others"?: boolean,"include_own_private"?: boolean,"include_secret"?: boolean,"include_sources"?: (string)[],"name"?: string,"owner_member_id"?: string,"people_member_ids"?: (string)[],"source"?: string,"token"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "outgoing_calendars_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outgoing_calendars_owner_member_id_family_id_fkey"
      columns: ["owner_member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"photo_copies": {
                  Row: {
                    "bucket": string,"created_at": string,"family_id": string,"from_path": string,"to_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"created_at"?: string,"family_id": string,"from_path": string,"to_path": string
                  }
                  Update: {
                    "bucket"?: string,"created_at"?: string,"family_id"?: string,"from_path"?: string,"to_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "photo_copies_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"public_recipe_index": {
                  Row: {
                    "family_id": string,"list_id": string,"name": string,"recipe_id": string,"words": unknown
                  }
                  ComputedFields: never
                  Insert: {
                    "family_id": string,"list_id": string,"name": string,"recipe_id": string,"words": unknown
                  }
                  Update: {
                    "family_id"?: string,"list_id"?: string,"name"?: string,"recipe_id"?: string,"words"?: unknown
                  }
                  Relationships: [
                    {
      foreignKeyName: "public_recipe_index_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "public_recipe_index_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "public_recipe_index_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: true
      referencedRelation: "recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"public_recipe_saves": {
                  Row: {
                    "family_id": string,"recipe_id": string,"saved_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "family_id": string,"recipe_id": string,"saved_at"?: string
                  }
                  Update: {
                    "family_id"?: string,"recipe_id"?: string,"saved_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "public_recipe_saves_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "public_recipe_saves_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"push_devices": {
                  Row: {
                    "app_version": string | null,"created_at": string,"device_id": string,"disabled_at": string | null,"expo_push_token": string | null,"family_id": string,"id": string,"last_seen_at": string,"live_activity_start_token": string | null,"member_id": string,"platform": string,"prefs": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_version"?: string | null,"created_at"?: string,"device_id": string,"disabled_at"?: string | null,"expo_push_token"?: string | null,"family_id": string,"id"?: string,"last_seen_at"?: string,"live_activity_start_token"?: string | null,"member_id": string,"platform": string,"prefs"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "app_version"?: string | null,"created_at"?: string,"device_id"?: string,"disabled_at"?: string | null,"expo_push_token"?: string | null,"family_id"?: string,"id"?: string,"last_seen_at"?: string,"live_activity_start_token"?: string | null,"member_id"?: string,"platform"?: string,"prefs"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_devices_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_devices_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"recipe_ingredients": {
                  Row: {
                    "catalog_key": string | null,"created_at": string,"created_by": string | null,"family_id": string,"id": string,"name": string,"piece_noun_plural": string | null,"piece_noun_singular": string | null,"position": number,"prep_note": string | null,"quantity": number | null,"recipe_id": string,"size_word": Database["public"]['Enums']["size_word"] | null,"source": string,"unit": Database["public"]['Enums']["unit"] | null,"updated_at": string,"updated_by": string | null,"weight_per_piece_g": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "catalog_key"?: string | null,"created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"name": string,"piece_noun_plural"?: string | null,"piece_noun_singular"?: string | null,"position": number,"prep_note"?: string | null,"quantity"?: number | null,"recipe_id": string,"size_word"?: Database["public"]['Enums']["size_word"] | null,"source"?: string,"unit"?: Database["public"]['Enums']["unit"] | null,"updated_at"?: string,"updated_by"?: string | null,"weight_per_piece_g"?: number | null
                  }
                  Update: {
                    "catalog_key"?: string | null,"created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"name"?: string,"piece_noun_plural"?: string | null,"piece_noun_singular"?: string | null,"position"?: number,"prep_note"?: string | null,"quantity"?: number | null,"recipe_id"?: string,"size_word"?: Database["public"]['Enums']["size_word"] | null,"source"?: string,"unit"?: Database["public"]['Enums']["unit"] | null,"updated_at"?: string,"updated_by"?: string | null,"weight_per_piece_g"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_ingredients_catalog_key_fkey"
      columns: ["catalog_key"]
isOneToOne: false
      referencedRelation: "catalog_ingredients"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "recipe_ingredients_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_ingredients_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"recipe_steps": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"family_id": string,"id": string,"name": string | null,"photo_path": string | null,"position": number,"recipe_id": string,"source": string,"temp_check_c": number | null,"temp_check_text": string | null,"timer_label": string | null,"timer_seconds": number | null,"tip": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"name"?: string | null,"photo_path"?: string | null,"position": number,"recipe_id": string,"source"?: string,"temp_check_c"?: number | null,"temp_check_text"?: string | null,"timer_label"?: string | null,"timer_seconds"?: number | null,"tip"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"name"?: string | null,"photo_path"?: string | null,"position"?: number,"recipe_id"?: string,"source"?: string,"temp_check_c"?: number | null,"temp_check_text"?: string | null,"timer_label"?: string | null,"timer_seconds"?: number | null,"tip"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_steps_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_steps_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"recipe_variants": {
                  Row: {
                    "changes": NonNullable<Json>,"created_at": string,"created_by": string | null,"family_id": string,"id": string,"kind": Database["public"]['Enums']["variant_kind"],"name": string,"position": number,"recipe_id": string,"source": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "changes"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"kind": Database["public"]['Enums']["variant_kind"],"name": string,"position": number,"recipe_id": string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "changes"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["variant_kind"],"name"?: string,"position"?: number,"recipe_id"?: string,"source"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_variants_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_variants_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"recipes": {
                  Row: {
                    "base_name": string | null,"best_months": (number)[],"created_at": string,"created_by": string | null,"cuisine": string | null,"deleted_at": string | null,"deleted_by": string | null,"description": string | null,"family_id": string,"followed_from": string | null,"followed_maker": string | null,"followed_version": string | null,"has_scale": boolean | null,"has_thermometer": boolean | null,"id": string,"keep_awake": boolean | null,"name": string,"photo_path": string | null,"prep_minutes": number | null,"saved_from": string | null,"serves": number,"source": string,"source_text": string | null,"total_minutes": number | null,"units": Database["public"]['Enums']["unit_system"] | null,"updated_at": string,"updated_by": string | null,"_lent_folder": string | null,"_shared_recipe_source": Json | null
                  }
                  ComputedFields: "_lent_folder" | "_shared_recipe_source"
                  Insert: {
                    "base_name"?: string | null,"best_months"?: (number)[],"created_at"?: string,"created_by"?: string | null,"cuisine"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"description"?: string | null,"family_id": string,"followed_from"?: string | null,"followed_maker"?: string | null,"followed_version"?: string | null,"has_scale"?: boolean | null,"has_thermometer"?: boolean | null,"id"?: string,"keep_awake"?: boolean | null,"name": string,"photo_path"?: string | null,"prep_minutes"?: number | null,"saved_from"?: string | null,"serves"?: number,"source"?: string,"source_text"?: string | null,"total_minutes"?: number | null,"units"?: Database["public"]['Enums']["unit_system"] | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "base_name"?: string | null,"best_months"?: (number)[],"created_at"?: string,"created_by"?: string | null,"cuisine"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"description"?: string | null,"family_id"?: string,"followed_from"?: string | null,"followed_maker"?: string | null,"followed_version"?: string | null,"has_scale"?: boolean | null,"has_thermometer"?: boolean | null,"id"?: string,"keep_awake"?: boolean | null,"name"?: string,"photo_path"?: string | null,"prep_minutes"?: number | null,"saved_from"?: string | null,"serves"?: number,"source"?: string,"source_text"?: string | null,"total_minutes"?: number | null,"units"?: Database["public"]['Enums']["unit_system"] | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipes_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"reminder_deliveries": {
                  Row: {
                    "event_id": string,"family_id": string,"id": string,"kind": string,"member_id": string,"occurrence_date": string,"sent_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"family_id": string,"id"?: string,"kind": string,"member_id": string,"occurrence_date": string,"sent_at"?: string
                  }
                  Update: {
                    "event_id"?: string,"family_id"?: string,"id"?: string,"kind"?: string,"member_id"?: string,"occurrence_date"?: string,"sent_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_deliveries_event_id_family_id_fkey"
      columns: ["event_id","family_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "reminder_deliveries_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminder_deliveries_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"reminder_nudges": {
                  Row: {
                    "family_id": string,"id": string,"kind": string,"late_from": string,"member_id": string,"reminder_id": string,"sent_at": string,"slot_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "family_id": string,"id"?: string,"kind": string,"late_from": string,"member_id": string,"reminder_id": string,"sent_at"?: string,"slot_at": string
                  }
                  Update: {
                    "family_id"?: string,"id"?: string,"kind"?: string,"late_from"?: string,"member_id"?: string,"reminder_id"?: string,"sent_at"?: string,"slot_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_nudges_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminder_nudges_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "reminder_nudges_reminder_id_family_id_fkey"
      columns: ["reminder_id","family_id"]
isOneToOne: false
      referencedRelation: "reminders"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"reminder_occurrences": {
                  Row: {
                    "closed_at": string,"closed_by": string | null,"created_at": string,"created_by": string | null,"due_at": string,"family_id": string,"id": string,"reminder_id": string,"source": string,"status": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_at": string,"family_id": string,"id"?: string,"reminder_id": string,"source"?: string,"status": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "closed_at"?: string,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_at"?: string,"family_id"?: string,"id"?: string,"reminder_id"?: string,"source"?: string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_occurrences_closed_by_family_id_fkey"
      columns: ["closed_by","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "reminder_occurrences_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminder_occurrences_reminder_id_family_id_fkey"
      columns: ["reminder_id","family_id"]
isOneToOne: false
      referencedRelation: "reminders"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"reminders": {
                  Row: {
                    "assignee_id": string | null,"completed_at": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"due_at": string,"family_id": string,"has_time": boolean,"id": string,"kind": string,"next_due_at": string | null,"notes": string | null,"repeat_from": string | null,"repeat_rule": Json | null,"rollover": string,"snoozed_until": string | null,"source": string,"survey_instance_id": string | null,"title": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"due_at": string,"family_id": string,"has_time": boolean,"id"?: string,"kind"?: string,"next_due_at"?: string | null,"notes"?: string | null,"repeat_from"?: string | null,"repeat_rule"?: Json | null,"rollover": string,"snoozed_until"?: string | null,"source"?: string,"survey_instance_id"?: string | null,"title": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"due_at"?: string,"family_id"?: string,"has_time"?: boolean,"id"?: string,"kind"?: string,"next_due_at"?: string | null,"notes"?: string | null,"repeat_from"?: string | null,"repeat_rule"?: Json | null,"rollover"?: string,"snoozed_until"?: string | null,"source"?: string,"survey_instance_id"?: string | null,"title"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_assignee_id_family_id_fkey"
      columns: ["assignee_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "reminders_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminders_survey_instance_id_fkey"
      columns: ["survey_instance_id"]
isOneToOne: false
      referencedRelation: "survey_instances"
      referencedColumns: ["id"]
    }
                  ]
                },"review_families": {
                  Row: {
                    "family_id": string,"platform": string
                  }
                  ComputedFields: never
                  Insert: {
                    "family_id": string,"platform": string
                  }
                  Update: {
                    "family_id"?: string,"platform"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_families_family_id_fkey"
      columns: ["family_id"]
isOneToOne: true
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"review_seed": {
                  Row: {
                    "one": boolean,"seed": string
                  }
                  ComputedFields: never
                  Insert: {
                    "one"?: boolean,"seed"?: string
                  }
                  Update: {
                    "one"?: boolean,"seed"?: string
                  }
                  Relationships: [
                    
                  ]
                },"share_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"include_tips": boolean,"include_variants": boolean,"recipe_id": string,"source": string,"stopped_at": string | null,"stopped_by": string | null,"stopped_source": string | null,"token": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"include_tips"?: boolean,"include_variants"?: boolean,"recipe_id": string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"include_tips"?: boolean,"include_variants"?: boolean,"recipe_id"?: string,"source"?: string,"stopped_at"?: string | null,"stopped_by"?: string | null,"stopped_source"?: string | null,"token"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "share_links_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "share_links_recipe_id_family_id_fkey"
      columns: ["recipe_id","family_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"survey_checks": {
                  Row: {
                    "checked_on": string,"family_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_on": string,"family_id": string
                  }
                  Update: {
                    "checked_on"?: string,"family_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "survey_checks_family_id_fkey"
      columns: ["family_id"]
isOneToOne: true
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                },"survey_coverage": {
                  Row: {
                    "covered_at": string,"family_id": string,"feature": Database["public"]['Enums']["usage_feature"],"instance_id": string | null,"scenario": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "covered_at"?: string,"family_id": string,"feature": Database["public"]['Enums']["usage_feature"],"instance_id"?: string | null,"scenario": string,"version": number
                  }
                  Update: {
                    "covered_at"?: string,"family_id"?: string,"feature"?: Database["public"]['Enums']["usage_feature"],"instance_id"?: string | null,"scenario"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "survey_coverage_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "survey_coverage_instance_id_fkey"
      columns: ["instance_id"]
isOneToOne: false
      referencedRelation: "survey_instances"
      referencedColumns: ["id"]
    }
                  ]
                },"survey_instances": {
                  Row: {
                    "created_at": string,"expires_at": string,"family_id": string,"first_completed_at": string | null,"first_completed_by": string | null,"id": string,"sets": NonNullable<Json>,"snapshot": NonNullable<Json>,"source": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string,"family_id": string,"first_completed_at"?: string | null,"first_completed_by"?: string | null,"id"?: string,"sets": NonNullable<Json>,"snapshot": NonNullable<Json>,"source"?: string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"family_id"?: string,"first_completed_at"?: string | null,"first_completed_by"?: string | null,"id"?: string,"sets"?: NonNullable<Json>,"snapshot"?: NonNullable<Json>,"source"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "survey_instances_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "survey_instances_first_completed_by_fkey"
      columns: ["first_completed_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"survey_overrides": {
                  Row: {
                    "cadence_days": number | null,"channels": NonNullable<Json>,"family_id": string,"forced_sets": NonNullable<Json>,"ignore_coverage": boolean,"paused": boolean,"send_requested_at": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cadence_days"?: number | null,"channels"?: NonNullable<Json>,"family_id": string,"forced_sets"?: NonNullable<Json>,"ignore_coverage"?: boolean,"paused"?: boolean,"send_requested_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "cadence_days"?: number | null,"channels"?: NonNullable<Json>,"family_id"?: string,"forced_sets"?: NonNullable<Json>,"ignore_coverage"?: boolean,"paused"?: boolean,"send_requested_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "survey_overrides_family_id_fkey"
      columns: ["family_id"]
isOneToOne: true
      referencedRelation: "families"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "survey_overrides_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"survey_recipients": {
                  Row: {
                    "completed_at": string | null,"emailed_at": string | null,"family_id": string,"followed_up_at": string | null,"instance_id": string,"member_id": string,"pushed_at": string | null,"status": string,"unsubscribe_token": string,"unsubscribe_tracked_at": string | null,"unsubscribed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"emailed_at"?: string | null,"family_id": string,"followed_up_at"?: string | null,"instance_id": string,"member_id": string,"pushed_at"?: string | null,"status"?: string,"unsubscribe_token"?: string,"unsubscribe_tracked_at"?: string | null,"unsubscribed_at"?: string | null
                  }
                  Update: {
                    "completed_at"?: string | null,"emailed_at"?: string | null,"family_id"?: string,"followed_up_at"?: string | null,"instance_id"?: string,"member_id"?: string,"pushed_at"?: string | null,"status"?: string,"unsubscribe_token"?: string,"unsubscribe_tracked_at"?: string | null,"unsubscribed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "survey_recipients_instance_id_family_id_fkey"
      columns: ["instance_id","family_id"]
isOneToOne: false
      referencedRelation: "survey_instances"
      referencedColumns: ["id","family_id"]
    },{
      foreignKeyName: "survey_recipients_member_id_family_id_fkey"
      columns: ["member_id","family_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id","family_id"]
    }
                  ]
                },"survey_responses": {
                  Row: {
                    "answered_at": string,"family_id": string,"instance_id": string,"member_id": string,"question_id": string,"value": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string,"family_id": string,"instance_id": string,"member_id": string,"question_id": string,"value"?: Json | null
                  }
                  Update: {
                    "answered_at"?: string,"family_id"?: string,"instance_id"?: string,"member_id"?: string,"question_id"?: string,"value"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "survey_responses_instance_id_member_id_fkey"
      columns: ["instance_id","member_id"]
isOneToOne: false
      referencedRelation: "survey_recipients"
      referencedColumns: ["instance_id","member_id"]
    }
                  ]
                },"title_cache": {
                  Row: {
                    "body": NonNullable<Json>,"fetched_at": string,"key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": NonNullable<Json>,"fetched_at"?: string,"key": string
                  }
                  Update: {
                    "body"?: NonNullable<Json>,"fetched_at"?: string,"key"?: string
                  }
                  Relationships: [
                    
                  ]
                },"title_calls": {
                  Row: {
                    "calls": number,"recipe_searches": number,"recipe_searches_from": string,"user_id": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calls"?: number,"recipe_searches"?: number,"recipe_searches_from"?: string,"user_id": string,"window_start"?: string
                  }
                  Update: {
                    "calls"?: number,"recipe_searches"?: number,"recipe_searches_from"?: string,"user_id"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"title_watches": {
                  Row: {
                    "created_at": string,"created_by": string | null,"family_id": string,"id": string,"kind": string,"source": string,"tmdb_id": number,"updated_at": string,"updated_by": string | null,"watched_on": string,"who": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"family_id": string,"id"?: string,"kind": string,"source"?: string,"tmdb_id": number,"updated_at"?: string,"updated_by"?: string | null,"watched_on": string,"who": (string)[]
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"family_id"?: string,"id"?: string,"kind"?: string,"source"?: string,"tmdb_id"?: number,"updated_at"?: string,"updated_by"?: string | null,"watched_on"?: string,"who"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "title_watches_family_id_fkey"
      columns: ["family_id"]
isOneToOne: false
      referencedRelation: "families"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "_checkin_answers": {
                  Row: {
                    "answered_at": string | null,"question_id": string | null,"value": Json | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"_checkin_questions": {
                  Row: {
                    "feature": string | null,"question_id": string | null,"scenario": string | null,"type": string | null,"version": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"checkin_response_rate": {
                  Row: {
                    "done": number | null,"opened": number | null,"sent": number | null,"skipped": number | null,"week": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"checkin_results_by_question": {
                  Row: {
                    "answers": number | null,"average": number | null,"feature": string | null,"option_counts": Json | null,"question_id": string | null,"scenario": string | null,"type": string | null,"version": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"checkin_text_answers": {
                  Row: {
                    "answered_at": string | null,"feature": string | null,"question_id": string | null,"value": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"events_visible": {
                  Row: {
                    "category": string | null,"created_at": string | null,"created_by": string | null,"creator_member_id": string | null,"deleted_at": string | null,"deleted_by": string | null,"end_time": string | null,"ends_on": string | null,"exceptions": Json | null,"family_id": string | null,"id": string | null,"location": string | null,"members": Json | null,"notes": string | null,"recurrence": Json | null,"reminder": string | null,"removed_members": Json | null,"responsible_member_id": string | null,"slots": (string)[] | null,"source": string | null,"start_time": string | null,"starts_on": string | null,"surprise": Json | null,"time_type": string | null,"title": string | null,"updated_at": string | null,"updated_by": string | null,"view": string | null,"visibility": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"gift_chip_ins_visible": {
                  Row: {
                    "amount_cents": number | null,"created_at": string | null,"currency": string | null,"family_id": string | null,"gift_id": string | null,"guest_contact": string | null,"guest_name": string | null,"id": string | null,"list_id": string | null,"message": string | null,"revealed": boolean | null,"updated_at": string | null,"way_app": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"gift_claims_visible": {
                  Row: {
                    "created_at": string | null,"family_id": string | null,"gift_id": string | null,"guest_contact": string | null,"guest_name": string | null,"held_until": string | null,"id": string | null,"list_id": string | null,"message": string | null,"revealed": boolean | null,"status": string | null,"tracking": string | null,"updated_at": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"ingredient_facts": {
                  Row: {
                    "aisle": Database["public"]['Enums']["aisle"] | null,"catalog_key": string | null,"default_size": Database["public"]['Enums']["size_word"] | null,"density_g_per_ml": number | null,"diet": (string)[] | null,"family_ingredient_id": string | null,"name": string | null,"noun_plural": string | null,"noun_singular": string | null,"plural": string | null,"size_large_g": number | null,"size_medium_g": number | null,"size_small_g": number | null,"whole_only": boolean | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"ingredient_packs": {
                  Row: {
                    "catalog_key": string | null,"family_ingredient_id": string | null,"label": string | null,"loose": boolean | null,"position": number | null,"profile": Database["public"]['Enums']["store_profile"] | null,"size": number | null,"unit": Database["public"]['Enums']["unit"] | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "_act_as":
{ Args: { "claims": string }; Returns: string
                           },
"_activity_key":
{ Args: { "id": string,"payload": Json }; Returns: string
                           },
"_activity_kind":
{ Args: { "p_key": string }; Returns: string
                           },
"_add_to_auto_lists":
{ Args: { "p_family": string,"p_recipe": string }; Returns: undefined
                           },
"_assert_writable":
{ Args: { "fam": string }; Returns: undefined
                           },
"_assistant_for_redirects":
{ Args: { "uris": string }; Returns: string
                           },
"_assistant_sees_list":
{ Args: { "creator": string,"vis": string }; Returns: boolean
                           },
"_behind":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"s": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']> }; Returns: boolean
                           },
"_blocked_dish":
{ Args: { "t": string }; Returns: boolean
                           },
"_blocked_dish_pattern":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_blocked_words":
{ Args: { "t": string }; Returns: boolean
                           },
"_checkin_answer_ok":
{ Args: { "q": Json,"v": Json }; Returns: boolean
                           },
"_checkin_channels_ok":
{ Args: { "v": Json }; Returns: boolean
                           },
"_close_my_checkin_reminder":
{ Args: { "p_done": boolean,"p_instance": string,"p_member": string }; Returns: undefined
                           },
"_copy_id":
{ Args: { "p_copy": string,"p_original": string }; Returns: string
                           },
"_copy_ids":
{ Args: { "p_copy": string,"p_text": string }; Returns: string
                           },
"_copy_photo":
{ Args: { "p_copy": string,"p_family": string,"p_original": string,"p_path": string }; Returns: string
                           },
"_copy_recipe_list":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_author": string,"src": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']> }; Returns: undefined
                           },
"_created_event":
{ Args: { "eid": string }; Returns: boolean
                           },
"_default_slot_times":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"_delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"_demo_id":
{ Args: { "key": string,"ns": string }; Returns: string
                           },
"_end_follow":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']> }; Returns: undefined
                           },
"_end_follows":
{ Args: { "p_ref": string,"p_source": string }; Returns: undefined
                           },
"_enough_to_list":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']> }; Returns: boolean
                           },
"_event_changed_outside":
{ Args: { "at": string,"eid": string,"p_key": string }; Returns: Json
                           },
"_events_visible":
{ Args: Record<PropertyKey, never>; Returns: {
              "category": string,"created_at": string,"created_by": string,"creator_member_id": string,"deleted_at": string,"deleted_by": string,"end_time": string,"ends_on": string,"exceptions": Json,"family_id": string,"id": string,"location": string,"members": Json,"notes": string,"recurrence": Json,"reminder": string,"removed_members": Json,"responsible_member_id": string,"slots": (string)[],"source": string,"start_time": string,"starts_on": string,"surprise": Json,"time_type": string,"title": string,"updated_at": string,"updated_by": string,"view": string,"visibility": string
            }[]
                           },
"_example_recipe":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"_family_table":
{ Args: { "live": boolean,"t": unknown }; Returns: undefined
                           },
"_family_today":
{ Args: { "fam": string }; Returns: string
                           },
"_finish_survey_instance":
{ Args: { "p_instance": string }; Returns: undefined
                           },
"_first_blocked":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_about": string,"p_items": boolean,"p_name": string }; Returns: string
                           },
"_fold":
{ Args: { "t": string }; Returns: string
                           },
"_followed_copy":
{ Args: { "p_family": string,"p_maker": string,"s": Omit<Database["public"]['Tables']["recipes"]['Row'], Database["public"]['Tables']["recipes"]['ComputedFields']> }; Returns: string
                           },
"_followed_recipe":
{ Args: { "p_family": string,"p_maker": string,"s": Omit<Database["public"]['Tables']["recipes"]['Row'], Database["public"]['Tables']["recipes"]['ComputedFields']> }; Returns: string
                           },
"_follower_count":
{ Args: { "p_list": string }; Returns: number
                           },
"_forced_sets_ok":
{ Args: { "v": Json }; Returns: boolean
                           },
"_from_maker":
{ Args: { "p_language": string,"p_maker": string }; Returns: string
                           },
"_gift_chip_ins_visible":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount_cents": number,"created_at": string,"currency": string,"family_id": string,"gift_id": string,"guest_contact": string,"guest_name": string,"id": string,"list_id": string,"message": string,"revealed": boolean,"updated_at": string,"way_app": string
            }[]
                           },
"_gift_claim_active":
{ Args: { "c": Omit<Database["public"]['Tables']["gift_claims"]['Row'], Database["public"]['Tables']["gift_claims"]['ComputedFields']> }; Returns: boolean
                           },
"_gift_claims_visible":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"family_id": string,"gift_id": string,"guest_contact": string,"guest_name": string,"held_until": string,"id": string,"list_id": string,"message": string,"revealed": boolean,"status": string,"tracking": string,"updated_at": string
            }[]
                           },
"_gift_delivery":
{ Args: { "p_guest": string,"p_list": string }; Returns: Json
                           },
"_gift_expire":
{ Args: { "p_list": string }; Returns: number
                           },
"_gift_folder":
{ Args: { "adding": boolean,"path": string }; Returns: boolean
                           },
"_gift_for_guest":
{ Args: { "p_gift": string,"p_token": string }; Returns: {
              "access": string,
"can_edit": boolean,
"created_at": string,
"created_by": string | null,
"duration": string,
"expires_at": string | null,
"family_id": string,
"id": string,
"list_id": string,
"source": string,
"stopped_at": string | null,
"stopped_by": string | null,
"stopped_source": string | null,
"token": string,
"trip_id": string | null,
"updated_at": string,
"updated_by": string | null,
"was_public": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "list_share_links"
        isOneToOne: true
        isSetofReturn: false
      } },
"_gift_guest_count":
{ Args: { "p_chip_in": boolean,"p_guest": string,"p_link": string }; Returns: undefined
                           },
"_gift_list_closed":
{ Args: { "p_list": string }; Returns: boolean
                           },
"_gift_mode":
{ Args: { "p_list": string }; Returns: boolean
                           },
"_gift_reveal":
{ Args: { "p_list": string }; Returns: boolean
                           },
"_gift_state":
{ Args: { "g": Omit<Database["public"]['Tables']["gifts"]['Row'], Database["public"]['Tables']["gifts"]['ComputedFields']> }; Returns: Json
                           },
"_gift_tags_ok":
{ Args: { "xs": (string)[] }; Returns: boolean
                           },
"_grocery_share_link":
{ Args: { "p_token": string,"p_write": boolean }; Returns: {
              "can_edit": boolean,
"created_at": string,
"created_by": string | null,
"duration": string,
"expires_at": string | null,
"family_id": string,
"id": string,
"source": string,
"stopped_at": string | null,
"stopped_by": string | null,
"stopped_source": string | null,
"token": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "grocery_share_links"
        isOneToOne: true
        isSetofReturn: false
      } },
"_guest_changed_gift":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_from": Json,"p_gift": string,"p_guest": string,"p_to": Json }; Returns: undefined
                           },
"_guest_changed_note":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_guest": string,"p_to": string }; Returns: undefined
                           },
"_guest_edit_first":
{ Args: { "p_guest": string,"p_link": string }; Returns: boolean
                           },
"_guest_removed":
{ Args: { "p_guest": string,"p_id": string,"p_list": string }; Returns: boolean
                           },
"_guest_run":
{ Args: { "p_guest": string,"p_list": string }; Returns: {
              "after": NonNullable<Json>,
"before": NonNullable<Json>,
"family_id": string,
"guest": string,
"id": string,
"last_at": string,
"list_id": string,
"mixed": boolean,
"started_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "list_guest_edits"
        isOneToOne: true
        isSetofReturn: false
      } },
"_index_public_list":
{ Args: { "p_list": string,"p_recipes"?: (string)[] }; Returns: undefined
                           },
"_index_public_recipes":
{ Args: { "p_recipes": (string)[] }; Returns: undefined
                           },
"_ingredient_facts":
{ Args: { "fam": string }; Returns: {
              "aisle": Database["public"]['Enums']["aisle"],"catalog_key": string,"default_size": Database["public"]['Enums']["size_word"],"density_g_per_ml": number,"diet": (string)[],"family_ingredient_id": string,"name": string,"noun_plural": string,"noun_singular": string,"plural": string,"size_large_g": number,"size_medium_g": number,"size_small_g": number,"whole_only": boolean
            }[]
                           },
"_ingredient_packs":
{ Args: { "fam": string }; Returns: {
              "catalog_key": string,"family_ingredient_id": string,"label": string,"loose": boolean,"position": number,"profile": Database["public"]['Enums']["store_profile"],"size": number,"unit": Database["public"]['Enums']["unit"]
            }[]
                           },
"_is_review_family":
{ Args: { "fam": string }; Returns: boolean
                           },
"_is_review_user":
{ Args: { "uid": string }; Returns: boolean
                           },
"_lang":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_leaving":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"_lent_folder":
{ Args: { "r": Omit<Database["public"]['Tables']["recipes"]['Row'], Database["public"]['Tables']["recipes"]['ComputedFields']> }; Returns: string
                           },
"_list_followed":
{ Args: { "lid": string }; Returns: boolean
                           },
"_list_for_guest_edit":
{ Args: { "p_token": string,"p_type": string }; Returns: {
              "access": string,
"can_edit": boolean,
"created_at": string,
"created_by": string | null,
"duration": string,
"expires_at": string | null,
"family_id": string,
"id": string,
"list_id": string,
"source": string,
"stopped_at": string | null,
"stopped_by": string | null,
"stopped_source": string | null,
"token": string,
"trip_id": string | null,
"updated_at": string,
"updated_by": string | null,
"was_public": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "list_share_links"
        isOneToOne: true
        isSetofReturn: false
      } },
"_list_news_items":
{ Args: { "p_after": string,"p_list": string,"p_type": string,"p_until": string }; Returns: {
              "listed_at": string,"name": string,"new_at": string
            }[]
                           },
"_list_recipe_state":
{ Args: { "p_list": string,"p_recipe": string }; Returns: Json
                           },
"_list_share_count_save":
{ Args: { "p_link": string }; Returns: undefined
                           },
"_list_share_count_write":
{ Args: { "p_link": string }; Returns: undefined
                           },
"_list_share_link":
{ Args: { "p_token": string,"p_write": boolean }; Returns: {
              "access": string,
"can_edit": boolean,
"created_at": string,
"created_by": string | null,
"duration": string,
"expires_at": string | null,
"family_id": string,
"id": string,
"list_id": string,
"source": string,
"stopped_at": string | null,
"stopped_by": string | null,
"stopped_source": string | null,
"token": string,
"trip_id": string | null,
"updated_at": string,
"updated_by": string | null,
"was_public": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "list_share_links"
        isOneToOne: true
        isSetofReturn: false
      } },
"_list_share_ping_list":
{ Args: { "p_list": string }; Returns: undefined
                           },
"_load_catalog":
{ Args: { "data": Json }; Returns: undefined
                           },
"_lock_followed":
{ Args: { "p_family": string }; Returns: undefined
                           },
"_lock_owner":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_log_app_write":
{ Args: { "op": string,"r": Json,"tbl": string,"was": Json }; Returns: undefined
                           },
"_maker_hidden":
{ Args: { "p_maker": string }; Returns: boolean
                           },
"_managed":
{ Args: { "fam": string,"member_id": string }; Returns: {
              "checkin_email_opt_out": boolean,
"color": Database["public"]['Enums']["member_color"],
"created_at": string,
"created_by": string | null,
"display_name": string,
"family_id": string,
"id": string,
"joined_at": string,
"language": string,
"managed_by": string | null,
"onboarding_completed_at": string | null,
"onboarding_step": string | null,
"role": Database["public"]['Enums']["member_role"],
"source": string,
"updated_at": string,
"updated_by": string | null,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "members"
        isOneToOne: true
        isSetofReturn: false
      } },
"_masked_photo":
{ Args: { "item": string,"path": string }; Returns: string
                           },
"_match_ingredients":
{ Args: { "fam": string,"queries": Json }; Returns: {
              "aisle": Database["public"]['Enums']["aisle"],"catalog_key": string,"default_size": Database["public"]['Enums']["size_word"],"density_g_per_ml": number,"diet": (string)[],"family_ingredient_id": string,"how": string,"idx": number,"name": string,"noun_plural": string,"noun_singular": string,"plural": string,"size_large_g": number,"size_medium_g": number,"size_small_g": number,"whole_only": boolean
            }[]
                           },
"_may_search_recipes":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"_me_locked":
{ Args: Record<PropertyKey, never>; Returns: {
              "checkin_email_opt_out": boolean,
"color": Database["public"]['Enums']["member_color"],
"created_at": string,
"created_by": string | null,
"display_name": string,
"family_id": string,
"id": string,
"joined_at": string,
"language": string,
"managed_by": string | null,
"onboarding_completed_at": string | null,
"onboarding_step": string | null,
"role": Database["public"]['Enums']["member_role"],
"source": string,
"updated_at": string,
"updated_by": string | null,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "members"
        isOneToOne: true
        isSetofReturn: false
      } },
"_my_away_time_zone":
{ Args: { "p_family": string }; Returns: string
                           },
"_my_checkin":
{ Args: { "p_instance": string }; Returns: {
              "completed_at": string | null,
"emailed_at": string | null,
"family_id": string,
"followed_up_at": string | null,
"instance_id": string,
"member_id": string,
"pushed_at": string | null,
"status": string,
"unsubscribe_token": string,
"unsubscribe_tracked_at": string | null,
"unsubscribed_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "survey_recipients"
        isOneToOne: true
        isSetofReturn: false
      } },
"_my_member_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_new_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_new_feed_token":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_new_in_list":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_listed_at": string }; Returns: string
                           },
"_next_color":
{ Args: { "fam": string }; Returns: Database["public"]['Enums']["member_color"]
                           },
"_open_invite":
{ Args: { "lock"?: boolean,"token": string }; Returns: {
              "code": string | null,
"created_at": string,
"created_by": string,
"expires_at": string,
"family_id": string,
"id": string,
"member_id": string | null,
"revoked_at": string | null,
"revoked_by": string | null,
"shared": boolean,
"source": string,
"token": string | null,
"token_hash": string,
"used_at": string | null,
"used_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"_outgoing_people_match":
{ Args: { "everyone": boolean,"others": boolean,"people": (string)[],"who": (string)[] }; Returns: boolean
                           },
"_override_keys_ok":
{ Args: { "o": Json }; Returns: boolean
                           },
"_own_gift_photos":
{ Args: { "p_list": string,"p_source": string }; Returns: undefined
                           },
"_own_list_items":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_author"?: string }; Returns: undefined
                           },
"_own_recipes":
{ Args: { "p_author": string,"p_ids": (string)[],"p_language": string }; Returns: undefined
                           },
"_plain_text":
{ Args: { "t": string }; Returns: string
                           },
"_public_gifts":
{ Args: { "p_list": string }; Returns: {
              "chip_in": boolean,
"created_at": string,
"created_by": string | null,
"currency": string | null,
"deleted_at": string | null,
"deleted_by": string | null,
"family_id": string,
"id": string,
"list_id": string,
"most_wanted": boolean,
"name": string,
"new_at": string | null,
"note": string,
"photo_path": string | null,
"position": number,
"price_cents": number | null,
"shop_name": string | null,
"shop_url": string | null,
"source": string,
"tags": (string)[],
"updated_at": string,
"updated_by": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "gifts"
        isOneToOne: false
        isSetofReturn: true
      } },
"_public_items_changed":
{ Args: { "p_lists": (string)[] }; Returns: undefined
                           },
"_public_list_head":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']> }; Returns: Json
                           },
"_public_list_link":
{ Args: { "p_list": string }; Returns: undefined
                           },
"_public_list_of":
{ Args: { "p_recipe": string }; Returns: {
              "auto_add": boolean,
"body": string,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"deleted_by": string | null,
"edited_at": string,
"edited_by": string | null,
"edited_via_link": boolean,
"family_id": string,
"follow_ended_at": string | null,
"follows_maker": string | null,
"follows_ref": string | null,
"follows_source": string | null,
"id": string,
"name": string,
"public": boolean,
"public_about": string | null,
"public_at": string | null,
"public_blocked_at": string | null,
"public_name": string | null,
"settings": NonNullable<Json>,
"source": string,
"sync_failed_at": string | null,
"synced_at": string | null,
"titles_language": string,
"type": string,
"updated_at": string,
"updated_by": string | null,
"visibility": string
            }
                          SetofOptions: {
        from: "*"
        to: "lists"
        isOneToOne: true
        isSetofReturn: false
      } },
"_public_recipe_row":
{ Args: { "p_maker": string,"p_recipe": string }; Returns: Json
                           },
"_public_recipes":
{ Args: { "p_list": string }; Returns: {
              "listed_at": string,"recipe_id": string,"version": string
            }[]
                           },
"_public_titles":
{ Args: { "p_list": string }; Returns: Json
                           },
"_push_prefs_ok":
{ Args: { "p": Json }; Returns: boolean
                           },
"_read_only_exempt_table":
{ Args: { "t": unknown }; Returns: boolean
                           },
"_recipe_files":
{ Args: { "p_recipe": string }; Returns: string[]
                           },
"_recipe_folder_deleted":
{ Args: { "path": string }; Returns: boolean
                           },
"_recipe_followed":
{ Args: { "rid": string }; Returns: boolean
                           },
"_recipe_query":
{ Args: { "p_words": (string)[] }; Returns: unknown
                           },
"_record_usage":
{ Args: { "p_feature": Database["public"]['Enums']["usage_feature"] }; Returns: undefined
                           },
"_refresh_lent":
{ Args: { "p_list"?: string,"p_source": string }; Returns: undefined
                           },
"_reminder_state":
{ Args: { "p_family": string,"p_now": string,"p_tz": string }; Returns: {
              "assignee_id": string,"created_at": string,"created_by": string,"due_at": string,"due_on": string,"has_time": boolean,"id": string,"kind": string,"late_days": number,"late_from": string,"late_hours": number,"next_due_at": string,"notes": string,"on_home": boolean,"repeat_from": string,"repeat_rule": Json,"rollover": string,"section": string,"snoozed": boolean,"snoozed_until": string,"sort_at": string,"source": string,"survey_instance_id": string,"title": string,"updated_at": string
            }[]
                           },
"_reminder_time_zone":
{ Args: { "p_family": string,"p_tz": string }; Returns: string
                           },
"_request_source":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_require_app_admin":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"_require_owner":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_require_user":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_retire_followed":
{ Args: { "p_family": string }; Returns: undefined
                           },
"_review_recipes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"_row_fingerprint":
{ Args: { "r": Json }; Returns: string
                           },
"_same_clock":
{ Args: { "a": string,"b": string }; Returns: boolean
                           },
"_search_singular":
{ Args: { "w": string }; Returns: string
                           },
"_search_text":
{ Args: { "t": string }; Returns: string
                           },
"_search_words":
{ Args: { "t": string }; Returns: (string)[]
                           },
"_seed_recipe":
{ Args: { "author": string,"fam": string,"ns": string,"recipe": Json,"src": string }; Returns: string
                           },
"_sees_event":
{ Args: { "eid": string }; Returns: boolean
                           } |
{ Args: { "creator": string,"eid": string,"vis": string }; Returns: boolean
                           },
"_sees_list":
{ Args: { "lid": string }; Returns: boolean
                           } |
{ Args: { "creator": string,"vis": string }; Returns: boolean
                           },
"_sees_logged_app_event":
{ Args: { "actor": string,"eid": string,"secret": boolean,"surprise": boolean }; Returns: boolean
                           },
"_sees_logged_event":
{ Args: { "actor": string,"eid": string,"secret": boolean }; Returns: boolean
                           },
"_sees_logged_list":
{ Args: { "actor": string,"lid": string,"private": boolean }; Returns: boolean
                           },
"_sees_logged_watch":
{ Args: { "actor": string,"p_kind": string,"p_tmdb": number }; Returns: boolean
                           },
"_sees_title":
{ Args: { "p_kind": string,"p_tmdb": number }; Returns: boolean
                           },
"_series_last_bound":
{ Args: { "recurrence": Json,"starts_on": string }; Returns: string
                           },
"_set_list_gifts":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_author"?: string,"src": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']> }; Returns: undefined
                           },
"_set_list_recipe":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"p_recipe": string,"p_state": Json }; Returns: boolean
                           },
"_set_list_recipes":
{ Args: { "l": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']>,"src": Omit<Database["public"]['Tables']["lists"]['Row'], Database["public"]['Tables']["lists"]['ComputedFields']> }; Returns: undefined
                           },
"_set_list_titles":
{ Args: { "p_author"?: string,"p_first": boolean,"p_list": string,"p_titles": Json }; Returns: boolean
                           },
"_shared_recipe_base":
{ Args: { "p_token": string }; Returns: Json
                           },
"_shared_recipe_body":
{ Args: { "p_by": string,"p_tips": boolean,"p_variants": boolean,"r": Omit<Database["public"]['Tables']["recipes"]['Row'], Database["public"]['Tables']["recipes"]['ComputedFields']> }; Returns: Json
                           },
"_shared_recipe_source":
{ Args: { "r": Omit<Database["public"]['Tables']["recipes"]['Row'], Database["public"]['Tables']["recipes"]['ComputedFields']> }; Returns: Json
                           },
"_short_texts":
{ Args: { "n": number,"xs": (string)[] }; Returns: boolean
                           },
"_slot_times_ok":
{ Args: { "t": Json }; Returns: boolean
                           },
"_slots_range":
{ Args: { "edge": string,"slots": (string)[],"t": Json }; Returns: string
                           },
"_subscription_counts":
{ Args: { "s": Omit<Database["public"]['Tables']["family_subscriptions"]['Row'], Database["public"]['Tables']["family_subscriptions"]['ComputedFields']> }; Returns: boolean
                           },
"_sync_cocon_followers":
{ Args: { "p_final"?: boolean,"p_only"?: string,"p_source": string }; Returns: undefined
                           },
"_sync_flag":
{ Args: { "p_on": string }; Returns: string
                           },
"_take_founders_place":
{ Args: { "fam": string }; Returns: number
                           },
"_tell_family":
{ Args: { "p_family": string,"p_id": string,"p_table": string }; Returns: undefined
                           },
"_title_details":
{ Args: { "t": Omit<Database["public"]['Tables']["list_titles"]['Row'], Database["public"]['Tables']["list_titles"]['ComputedFields']> }; Returns: Json
                           },
"_title_state":
{ Args: { "t": Omit<Database["public"]['Tables']["list_titles"]['Row'], Database["public"]['Tables']["list_titles"]['ComputedFields']> }; Returns: Json
                           },
"_token_hash":
{ Args: { "token": string }; Returns: string
                           },
"_undo_ai_change":
{ Args: { "p_key": string,"p_skip_changed"?: boolean }; Returns: Json
                           },
"_upcoming_events_of":
{ Args: { "fam": string,"member": string }; Returns: string[]
                           },
"_valid_packs":
{ Args: { "p": Json }; Returns: boolean
                           },
"_variant_changes_ok":
{ Args: { "changes": Json }; Returns: boolean
                           },
"_write_recipe_copy":
{ Args: { "p_copy": string,"p_maker": string,"s": Omit<Database["public"]['Tables']["recipes"]['Row'], Database["public"]['Tables']["recipes"]['ComputedFields']> }; Returns: undefined
                           },
"accept_invite":
{ Args: { "display_name": string,"replace_own_family"?: boolean,"token": string }; Returns: Json
                           },
"access_token_hook":
{ Args: { "event": Json }; Returns: Json
                           },
"activity_entries":
{ Args: { "p_actor"?: string,"p_before"?: string,"p_before_key"?: string,"p_limit"?: number,"p_source"?: string }; Returns: {
              "actor_id": string,"can_restore": boolean,"can_undo": boolean,"count": number,"created_at": string,"event_id": string,"event_name": string,"event_secret": boolean,"event_when": Json,"from_recipe_name": string,"key": string,"kind": string,"list_id": string,"list_name": string,"names": (string)[],"recipe_id": string,"recipe_name": string,"reminder_id": string,"reminder_name": string,"source": string,"undo_action": string,"undone_at": string,"undone_by": string
            }[]
                           },
"activity_filters":
{ Args: Record<PropertyKey, never>; Returns: {
              "actor_id": string,"source": string
            }[]
                           },
"add_list_title":
{ Args: { "p_list": string,"p_title": Json }; Returns: string
                           },
"add_managed_member":
{ Args: { "name": string,"pick"?: Database["public"]['Enums']["member_color"] }; Returns: string
                           },
"admin_find_family":
{ Args: { "p_email": string }; Returns: Json
                           },
"admin_free_plans":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_reset_checkins":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"admin_send_checkin_now":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"admin_set_free_plan":
{ Args: { "p_family": string,"p_until": string }; Returns: undefined
                           },
"ai_allowed":
{ Args: { "permission": string }; Returns: boolean
                           },
"app_store_record":
{ Args: { "p_environment": string,"p_expires_at": string,"p_original_transaction_id": string,"p_product_id": string,"p_signed_at": string,"p_status": string,"p_user": string }; Returns: Json
                           },
"app_store_subscriber":
{ Args: { "p_original_transaction_id": string }; Returns: string
                           },
"apple_keep_token":
{ Args: { "p_token": string,"p_user": string }; Returns: undefined
                           },
"apple_revocation_tried":
{ Args: { "p_id": number,"p_revoked": boolean }; Returns: undefined
                           },
"apple_tokens_to_revoke":
{ Args: { "p_user"?: string }; Returns: {
              "id": number,"refresh_token": string
            }[]
                           },
"assistant_for_redirect":
{ Args: { "uri": string }; Returns: string
                           },
"blocked_texts":
{ Args: { "p_texts": (string)[] }; Returns: (boolean)[]
                           },
"cancel_stale_cook_sessions":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"change_list_recipes":
{ Args: { "p_add": (string)[],"p_list": string,"p_remove": (string)[] }; Returns: number
                           },
"check_request":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"checkin_due_families":
{ Args: { "p_now": string }; Returns: {
              "family_id": string,"forced_sets": Json,"ignore_coverage": boolean,"requested": boolean,"source": string,"time_zone": string,"today": string
            }[]
                           },
"checkin_email_candidates":
{ Args: { "p_now": string }; Returns: {
              "device_lang": string,"email": string,"expires_at": string,"family_id": string,"instance_id": string,"language": string,"member_id": string,"name": string,"snapshot": Json,"time_zone": string,"unsubscribe_token": string
            }[]
                           },
"checkin_push_candidates":
{ Args: { "p_now": string }; Returns: {
              "due_at": string,"expires_at": string,"family_id": string,"instance_id": string,"kind": string,"member_id": string,"snapshot": Json,"time_zone": string
            }[]
                           },
"checkin_unsubscribe":
{ Args: { "p_token": string }; Returns: string
                           },
"choose_plan":
{ Args: { "p_track": string }; Returns: Json
                           },
"claim_home_time_zone":
{ Args: { "tz": string }; Returns: undefined
                           },
"contact_attempt":
{ Args: { "p_ip"?: string,"p_who": string }; Returns: boolean
                           },
"create_event_ics_ticket":
{ Args: { "p_date": string,"p_event_id": string,"p_source"?: string }; Returns: string
                           },
"create_family":
{ Args: { "display_name": string,"family_name": string,"pick"?: Database["public"]['Enums']["member_color"] }; Returns: string
                           },
"create_invite":
{ Args: { "for_member"?: string }; Returns: string
                           },
"create_outgoing_calendar":
{ Args: { "p_everyone"?: boolean,"p_member_ids"?: (string)[],"p_name": string,"p_notes"?: boolean,"p_others"?: boolean,"p_own_private"?: boolean,"p_secret"?: boolean,"p_sources"?: (string)[] }; Returns: Json
                           },
"create_recipe_list":
{ Args: { "p_auto_add": boolean,"p_name": string,"p_recipes": (string)[] }; Returns: string
                           },
"create_survey_instance":
{ Args: { "p_family": string,"p_now": string,"p_sets": Json,"p_snapshot": Json,"p_source": string }; Returns: string
                           },
"current_invite":
{ Args: { "for_member"?: string }; Returns: Json
                           },
"delete_family":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"dismiss_founders_invite":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"end_trakt_follows":
{ Args: { "p_ref": string }; Returns: undefined
                           },
"expire_survey_instances":
{ Args: { "p_now": string }; Returns: number
                           },
"family_access":
{ Args: { "fam": string }; Returns: Record<string, unknown>
                           },
"family_assistants":
{ Args: Record<PropertyKey, never>; Returns: {
              "assistant": string,"member_id": string
            }[]
                           },
"family_free_until":
{ Args: { "fam": string }; Returns: string
                           },
"family_quiet_hours":
{ Args: Record<PropertyKey, never>; Returns: {
              "member_id": string,"quiet_from": string,"quiet_to": string,"time_format": string
            }[]
                           },
"feature_usage_score":
{ Args: { "p_family": string,"p_from": string,"p_to": string }; Returns: {
              "active_days": number,"feature": Database["public"]['Enums']["usage_feature"],"last_used_day": string
            }[]
                           },
"feature_usage_seen":
{ Args: { "p_family": string }; Returns: {
              "feature": Database["public"]['Enums']["usage_feature"],"first_day": string,"last_day": string
            }[]
                           },
"find_public_lists":
{ Args: { "p_limit"?: number,"p_terms"?: (string)[],"p_type"?: string,"p_words"?: (string)[] }; Returns: Json
                           },
"find_public_recipes":
{ Args: { "p_offset"?: number,"p_query"?: string }; Returns: Json
                           },
"followed_list":
{ Args: { "p_list": string,"p_user": string }; Returns: Json
                           },
"followed_photos":
{ Args: { "p_bucket": string,"p_ids": (string)[],"p_user": string }; Returns: {
              "from_path": string,"path": string,"pending": boolean
            }[]
                           },
"followed_recipe_link":
{ Args: { "p_recipe": string }; Returns: {
              "name": string,"token": string
            }[]
                           },
"founders_cap":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"founders_places_left":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"free_gift_claim":
{ Args: { "p_claim": string }; Returns: boolean
                           },
"get_outgoing_calendar_plans":
{ Args: { "p_token": string }; Returns: Json
                           },
"gift_chip_hold":
{ Args: { "p_gift": string,"p_guest": string,"p_token": string }; Returns: Json
                           },
"gift_chip_in":
{ Args: { "p_amount_cents": number,"p_currency": string,"p_gift": string,"p_guest": string,"p_token": string,"p_way_app": string }; Returns: string
                           },
"gift_claim":
{ Args: { "p_gift": string,"p_guest": string,"p_ordered": boolean,"p_token": string }; Returns: Json
                           },
"gift_claim_confirm":
{ Args: { "p_gift": string,"p_guest": string,"p_token": string }; Returns: Json
                           },
"gift_claim_release":
{ Args: { "p_gift": string,"p_guest": string,"p_token": string }; Returns: boolean
                           },
"gift_list_dates":
{ Args: Record<PropertyKey, never>; Returns: {
              "chip_in": boolean,"event_date": string,"gift_mode": boolean,"list_id": string
            }[]
                           },
"gift_preview_call":
{ Args: { "p_photo": boolean }; Returns: boolean
                           },
"gift_statuses":
{ Args: { "p_list": string }; Returns: {
              "gift_id": string,"raised_cents": number,"taken": boolean
            }[]
                           },
"gift_tell":
{ Args: { "p_chip_in": string,"p_contact": string,"p_gift": string,"p_guest": string,"p_message": string,"p_name": string,"p_token": string,"p_tracking": string }; Returns: boolean
                           },
"hidden_makers_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"hide_maker":
{ Args: { "p_ref": string }; Returns: string
                           },
"invite_status":
{ Args: { "token": string }; Returns: Json
                           },
"is_app_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"join_founders_circle":
{ Args: { "p_family_id": string }; Returns: number
                           },
"join_shared_list":
{ Args: { "p_guest"?: string,"p_token": string }; Returns: Json
                           },
"joined_lists":
{ Args: Record<PropertyKey, never>; Returns: {
              "access": string,"created_at": string,"guest": string,"id": string,"items": number,"name": string,"ours": (string)[],"shared_by": (string)[],"token": string,"type": string
            }[]
                           },
"leave_founders_circle":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"leave_joined_list":
{ Args: { "p_id": string }; Returns: undefined
                           },
"lend_recipes":
{ Args: { "p_joined": string,"p_recipes": (string)[] }; Returns: Json
                           },
"list_guest_edit":
{ Args: { "p_list": string }; Returns: {
              "edited_at": string,"id": string
            }[]
                           },
"list_news_candidates":
{ Args: { "p_after"?: string,"p_limit"?: number,"p_now": string }; Returns: {
              "count": number,"day": string,"family_id": string,"id": string,"language": string,"list_id": string,"list_name": string,"maker": string,"member_id": string,"names": (string)[],"quiet_enabled": boolean,"quiet_from": string,"quiet_to": string,"time_zone": string,"type": string,"up_to": string
            }[]
                           },
"list_sources_call":
{ Args: { "p_op": string }; Returns: Json
                           },
"lookup_invite":
{ Args: { "code": string }; Returns: Json
                           },
"make_list_ours":
{ Args: { "p_list": string }; Returns: undefined
                           },
"make_owner":
{ Args: { "member_id": string }; Returns: undefined
                           },
"managed_member_upcoming_events":
{ Args: { "member_id": string }; Returns: number
                           },
"mark_survey_checked":
{ Args: { "p_day": string,"p_family": string }; Returns: undefined
                           },
"mark_title_watched":
{ Args: { "p_kind": string,"p_on"?: string,"p_tmdb_id": number,"p_who"?: (string)[] }; Returns: string
                           },
"match_ingredients":
{ Args: { "queries": Json }; Returns: {
              "aisle": Database["public"]['Enums']["aisle"],"catalog_key": string,"default_size": Database["public"]['Enums']["size_word"],"density_g_per_ml": number,"diet": (string)[],"family_ingredient_id": string,"how": string,"idx": number,"name": string,"noun_plural": string,"noun_singular": string,"plural": string,"size_large_g": number,"size_medium_g": number,"size_small_g": number,"whole_only": boolean
            }[]
                           },
"my_assistants":
{ Args: Record<PropertyKey, never>; Returns: {
              "assistant": string,"client_id": string,"client_name": string,"granted_at": string,"last_used_at": string
            }[]
                           },
"my_checkin_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_family_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"my_family_writable":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"my_plan":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"password_attempt_hook":
{ Args: { "event": Json }; Returns: Json
                           },
"photo_copies_due":
{ Args: { "p_limit": number,"p_user": string }; Returns: {
              "bucket": string,"from_path": string,"to_path": string
            }[]
                           },
"photos_copied":
{ Args: { "p_paths": (string)[] }; Returns: undefined
                           },
"public_list":
{ Args: { "p_ref": string }; Returns: Json
                           },
"public_list_followers":
{ Args: Record<PropertyKey, never>; Returns: {
              "follows": number,"list_id": string,"listed": boolean
            }[]
                           },
"public_photo_folders":
{ Args: { "p_ids": (string)[] }; Returns: {
              "family_id": string,"id": string
            }[]
                           },
"public_recipe":
{ Args: { "p_recipe": string }; Returns: Json
                           },
"purge_cleared_groceries":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_contact_attempts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_deleted_events":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_deleted_gifts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_deleted_lists":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_deleted_recipes":
{ Args: { "ids": (string)[] }; Returns: number
                           },
"purge_deleted_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_deleted_titles":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_feature_usage":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"purge_notification_history":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"recipes_due_for_purge":
{ Args: Record<PropertyKey, never>; Returns: {
              "family_id": string,"id": string
            }[]
                           },
"redeem_event_ics_ticket":
{ Args: { "p_ticket": string }; Returns: Json
                           },
"register_push_device":
{ Args: { "p_app_version": string,"p_device_id": string,"p_platform": string,"p_prefs": Json,"p_token": string }; Returns: undefined
                           },
"reminder_apply":
{ Args: { "p_closed": Json,"p_complete": boolean,"p_due_at": string,"p_from_due_at": string,"p_id": string,"p_next_due_at"?: string,"p_snoozed_until"?: string }; Returns: boolean
                           },
"reminder_candidates":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "created_at": string,"creator_member_id": string,"end_time": string,"ends_on": string,"exceptions": Json,"family_id": string,"hidden_from": (string)[],"id": string,"location": string,"members": Json,"recurrence": Json,"reminder": string,"responsible_member_id": string,"slots": (string)[],"start_time": string,"starts_on": string,"time_type": string,"title": string,"visibility": string
            }[]
                           },
"reminder_placed":
{ Args: { "p_id": string,"p_tz"?: string }; Returns: Json
                           },
"reminder_revert":
{ Args: { "p_due_at": string,"p_from_due_at": string,"p_id": string,"p_next_due_at"?: string,"p_reopen": (string)[],"p_snoozed_until"?: string }; Returns: boolean
                           },
"reminders_home":
{ Args: { "p_mine"?: boolean,"p_tz"?: string }; Returns: Json
                           },
"reminders_in_range":
{ Args: { "p_from": string,"p_to": string,"p_tz"?: string }; Returns: Json[]
                           },
"reminders_section":
{ Args: { "p_after_id"?: string,"p_after_sort"?: string,"p_assignee"?: string,"p_limit": number,"p_mine": boolean,"p_section": string,"p_tz"?: string }; Returns: Json[]
                           },
"remove_gift_chip_in":
{ Args: { "p_id": string }; Returns: boolean
                           },
"remove_managed_member":
{ Args: { "member_id": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "member_id": string }; Returns: undefined
                           },
"rename_family":
{ Args: { "family_name": string }; Returns: undefined
                           },
"rename_managed_member":
{ Args: { "member_id": string,"name": string }; Returns: undefined
                           },
"request_source":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"reset_outgoing_calendar_link":
{ Args: { "p_id": string }; Returns: string
                           },
"reset_review_family":
{ Args: { "p_alex": string,"p_owner": string,"p_platform": string }; Returns: string
                           },
"revoke_invite":
{ Args: { "for_member"?: string }; Returns: undefined
                           },
"save_checkin_answer":
{ Args: { "p_instance": string,"p_question": string,"p_value": Json }; Returns: undefined
                           },
"save_event":
{ Args: { "p_event": Json,"p_id"?: string,"p_members": Json,"p_surprise"?: Json }; Returns: string
                           },
"save_list":
{ Args: { "p_body": string,"p_list": string,"p_name": string,"p_seen": string }; Returns: string
                           },
"save_onboarding_settings":
{ Args: { "store_profile"?: Database["public"]['Enums']["store_profile"],"time_format": string,"units": Database["public"]['Enums']["unit_system"],"week_start": string }; Returns: undefined
                           },
"save_public_recipe":
{ Args: { "p_language": string,"p_recipe": string,"p_user": string }; Returns: string
                           },
"save_recipe_ingredients":
{ Args: { "p_ingredients": Json,"p_recipe_id": string }; Returns: undefined
                           },
"save_recipe_steps":
{ Args: { "p_recipe_id": string,"p_steps": Json }; Returns: undefined
                           },
"save_recipe_variants":
{ Args: { "p_recipe_id": string,"p_variants": Json }; Returns: undefined
                           },
"save_source_list":
{ Args: { "p_language": string,"p_maker"?: string,"p_mode": string,"p_name"?: string,"p_ref": string,"p_source": string,"p_titles"?: Json,"p_user": string }; Returns: string
                           },
"set_away_time_zone":
{ Args: { "p_asked": string,"p_away": string,"p_scope"?: string }; Returns: number
                           },
"set_display_name":
{ Args: { "display_name": string }; Returns: undefined
                           },
"set_event_notes":
{ Args: { "p_date": string,"p_event": string,"p_from": string,"p_to": string }; Returns: boolean
                           },
"set_gift_list_date":
{ Args: { "p_date": string,"p_list": string }; Returns: boolean
                           },
"set_gift_mode":
{ Args: { "p_list": string,"p_on": boolean }; Returns: boolean
                           },
"set_home_time_zone":
{ Args: { "tz": string }; Returns: undefined
                           },
"set_list_body":
{ Args: { "p_from": string,"p_list": string,"p_to": string }; Returns: boolean
                           },
"set_list_news":
{ Args: { "p_list": string,"p_on": boolean }; Returns: undefined
                           },
"set_list_public":
{ Args: { "p_about"?: string,"p_language"?: string,"p_list": string,"p_name"?: string,"p_public": boolean }; Returns: undefined
                           },
"set_list_settings":
{ Args: { "p_list": string,"p_patch": Json }; Returns: boolean
                           },
"set_member_color":
{ Args: { "member_id": string,"pick": Database["public"]['Enums']["member_color"] }; Returns: undefined
                           },
"set_my_language":
{ Args: { "language": string }; Returns: undefined
                           },
"set_onboarding_step":
{ Args: { "completed"?: boolean,"step": string }; Returns: undefined
                           },
"set_push_prefs":
{ Args: { "p_device_id": string,"p_prefs": Json }; Returns: undefined
                           },
"set_slot_times":
{ Args: { "p_times": Json }; Returns: number
                           },
"share_event":
{ Args: { "p_date": string,"p_event_id": string }; Returns: {
              "created": boolean,"created_at": string,"token": string
            }[]
                           },
"share_groceries":
{ Args: { "p_can_edit": boolean,"p_duration": string,"p_expires_at": string }; Returns: {
              "can_edit": boolean,"created": boolean,"created_at": string,"duration": string,"expires_at": string,"token": string
            }[]
                           },
"share_list":
{ Args: { "p_access"?: string,"p_can_edit"?: boolean,"p_duration": string,"p_expires_at": string,"p_list": string }; Returns: {
              "access": string,"can_edit": boolean,"created": boolean,"created_at": string,"duration": string,"expires_at": string,"token": string
            }[]
                           },
"share_recipe":
{ Args: { "p_recipe_id": string }; Returns: {
              "created": boolean,"created_at": string,"include_tips": boolean,"include_variants": boolean,"token": string
            }[]
                           },
"shared_event":
{ Args: { "p_token": string }; Returns: Json
                           },
"shared_groceries":
{ Args: { "p_token": string }; Returns: Json
                           },
"shared_grocery_add":
{ Args: { "p_core": string,"p_full": string,"p_name": string,"p_quantity": number,"p_token": string,"p_unit": string }; Returns: Json
                           },
"shared_grocery_check":
{ Args: { "p_checked": boolean,"p_ids": (string)[],"p_token": string }; Returns: number
                           },
"shared_grocery_clear":
{ Args: { "p_ids": (string)[],"p_token": string }; Returns: number
                           },
"shared_grocery_restore":
{ Args: { "p_ids": (string)[],"p_token": string }; Returns: number
                           },
"shared_list":
{ Args: { "p_guest"?: string,"p_token": string }; Returns: Json
                           },
"shared_list_item":
{ Args: { "p_gift"?: string,"p_guest": string,"p_item"?: Json,"p_op": string,"p_token": string }; Returns: Json
                           },
"shared_list_opened":
{ Args: { "p_guest": string,"p_token": string }; Returns: Json
                           },
"shared_list_recipe":
{ Args: { "p_recipe": string,"p_token": string }; Returns: Json
                           },
"shared_list_recipe_out":
{ Args: { "p_guest": string,"p_recipe": string,"p_restore"?: boolean,"p_token": string }; Returns: Json
                           },
"shared_list_save":
{ Args: { "p_added": boolean,"p_body": string,"p_guest": string,"p_token": string,"p_version": string }; Returns: Json
                           },
"shared_list_tick":
{ Args: { "p_checked": boolean,"p_guest"?: string,"p_line": number,"p_token": string,"p_version": string }; Returns: string
                           },
"shared_list_title":
{ Args: { "p_details"?: Json,"p_guest": string,"p_op": string,"p_title"?: string,"p_token": string }; Returns: Json
                           },
"shared_recipe":
{ Args: { "p_token": string }; Returns: Json
                           },
"shared_titles_call":
{ Args: { "p_token": string }; Returns: boolean
                           },
"show_makers":
{ Args: { "p_hidden"?: string }; Returns: undefined
                           },
"skip_checkin":
{ Args: { "p_instance": string }; Returns: undefined
                           },
"split_event":
{ Args: { "p_before": Json,"p_event": Json,"p_from": string,"p_id": string,"p_members": Json,"p_surprise"?: Json }; Returns: string
                           },
"stop_list_share":
{ Args: { "p_token": string }; Returns: boolean
                           },
"submit_checkin":
{ Args: { "p_instance": string }; Returns: boolean
                           },
"suggest_event_titles":
{ Args: { "p_limit"?: number,"p_query": string }; Returns: {
              "category": string,"end_time": string,"last_event_id": string,"location": string,"score": number,"slots": (string)[],"start_time": string,"time_type": string,"title": string
            }[]
                           },
"suggest_ingredients":
{ Args: { "lim"?: number,"q": string }; Returns: {
              "aisle": Database["public"]['Enums']["aisle"] | null,
"catalog_key": string | null,
"default_size": Database["public"]['Enums']["size_word"] | null,
"density_g_per_ml": number | null,
"diet": (string)[] | null,
"family_ingredient_id": string | null,
"name": string | null,
"noun_plural": string | null,
"noun_singular": string | null,
"plural": string | null,
"size_large_g": number | null,
"size_medium_g": number | null,
"size_small_g": number | null,
"whole_only": boolean | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ingredient_facts"
        isOneToOne: false
        isSetofReturn: true
      } },
"suggest_reminder_titles":
{ Args: { "p_limit"?: number,"p_query": string }; Returns: {
              "due_at": string,"has_time": boolean,"last_reminder_id": string,"score": number,"title": string
            }[]
                           },
"survey_override_used":
{ Args: { "p_family": string }; Returns: undefined
                           },
"sync_cocon_follow":
{ Args: { "p_list": string }; Returns: undefined
                           },
"sync_cocon_follows":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"sync_trakt_followers":
{ Args: { "p_language": string,"p_maker": string,"p_name": string,"p_ref": string,"p_titles": Json }; Returns: number
                           },
"take_back_recipe":
{ Args: { "p_joined": string,"p_recipe": string }; Returns: Json
                           },
"take_follow_ended":
{ Args: { "p_list": string }; Returns: boolean
                           },
"titles_call":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"todo_candidates":
{ Args: { "p_now": string }; Returns: {
              "family_id": string,"reminder": Json,"time_zone": string
            }[]
                           },
"todo_catch_up_families":
{ Args: { "p_now": string }; Returns: {
              "family_id": string,"time_zone": string
            }[]
                           },
"touch_assistant":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"track_usage":
{ Args: { "p_feature": Database["public"]['Enums']["usage_feature"] }; Returns: undefined
                           },
"trakt_follows_due":
{ Args: { "p_limit": number }; Returns: {
              "language": string,"ref": string
            }[]
                           },
"trakt_sync_failed":
{ Args: { "p_language": string,"p_ref": string }; Returns: undefined
                           },
"trial_reminder_candidates":
{ Args: { "p_now": string }; Returns: {
              "device_lang": string,"email": string,"family_id": string,"free_until": string,"language": string,"name": string,"time_zone": string,"track": string
            }[]
                           },
"undo_ai_change":
{ Args: { "p_key": string,"p_skip_changed"?: boolean }; Returns: Json
                           },
"undo_list_guest_edit":
{ Args: { "p_edit": string,"p_force"?: boolean }; Returns: string
                           },
"unregister_push_device":
{ Args: { "p_device_id": string }; Returns: undefined
                           },
"unskip_checkin":
{ Args: { "p_instance": string }; Returns: undefined
                           },
"unused_gift_photos":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"unverified_titles":
{ Args: { "p_limit"?: number,"p_list"?: string }; Returns: {
              "kind": string,"language": string,"list_id": string,"tmdb_id": number
            }[]
                           },
"verify_titles":
{ Args: { "p_asked"?: Json,"p_list": string,"p_titles": Json }; Returns: undefined
                           }
          }
          Enums: {
            "aisle": "produce"|"bakery"|"dairy_eggs"|"meat_fish"|"dry_goods"|"spices_baking"|"frozen"|"drinks"|"household"|"other","member_color": "honey"|"rose"|"sky"|"mint"|"lilac"|"peach"|"pistachio"|"clay","member_role": "owner"|"editor","size_word": "small"|"medium"|"large","store_profile": "us"|"eu","unit": "g"|"kg"|"ml"|"l"|"tsp"|"tbsp"|"cup"|"oz"|"lb"|"piece"|"pinch","unit_system": "metric"|"imperial","usage_feature": "recipes"|"groceries"|"cooking_mode"|"calendar"|"reminders"|"assistant","variant_kind": "option"|"version"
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
            "aisle": ["produce", "bakery", "dairy_eggs", "meat_fish", "dry_goods", "spices_baking", "frozen", "drinks", "household", "other"],"member_color": ["honey", "rose", "sky", "mint", "lilac", "peach", "pistachio", "clay"],"member_role": ["owner", "editor"],"size_word": ["small", "medium", "large"],"store_profile": ["us", "eu"],"unit": ["g", "kg", "ml", "l", "tsp", "tbsp", "cup", "oz", "lb", "piece", "pinch"],"unit_system": ["metric", "imperial"],"usage_feature": ["recipes", "groceries", "cooking_mode", "calendar", "reminders", "assistant"],"variant_kind": ["option", "version"]
          }
        }
} as const
