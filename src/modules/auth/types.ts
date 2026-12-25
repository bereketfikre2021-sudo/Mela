/**
 * Auth + business profile domain types.
 */
import type { BusinessType, ParentBusinessType } from './businessConfig'

export type { BusinessType, ParentBusinessType }

export interface Business {
  id: string
  owner_id: string
  name: string
  /** Simplified parent category (retail / fnb / service / personal) */
  type: ParentBusinessType
  /** Specific business choice within the parent category */
  subtype: string | null
  owner_name: string
  phone: string | null
  language: 'en' | 'am'
  closing_time: string | null
  avatar_url: string | null
  show_product_images: boolean
  /** Whether this workspace is active within the owner's plan limits */
  is_active: boolean
  created_at: string
  updated_at: string
}
export interface BusinessInput {
  name: string
  type: ParentBusinessType
  subtype?: string | null
  owner_name: string
  /** null for personal workspaces and flows that skip the phone step */
  phone: string | null
  language: 'en' | 'am'
  closing_time: string | null
  avatar_url?: string | null
  show_product_images?: boolean
}
export interface UserProfile {
  user_id: string
  active_business_id: string | null
  personal_workspace_id: string | null
  created_at: string
  updated_at: string
}
