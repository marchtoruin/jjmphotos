import type { MapPin } from '../data/mapTypes'
import type { SiteContent } from '../data/site'

export interface PhotoEntry {
  id?: string
  title?: string
  description?: string
  location?: string
  caption?: string
  orderByGallery?: Record<string, number>
  featuredOrder?: number
  hero?: boolean
  heroCrop?: string
  portrait?: boolean
}

export interface CategoryEntry {
  folder: string
  slug: string
  name?: string
}

export interface PhotoMetadata {
  version: number
  note?: string
  categories: CategoryEntry[]
  photos: Record<string, PhotoEntry>
}

export interface QueuedUploadFile {
  path: string
  name: string
  previewUrl: string
  contentBase64: string
}

export interface AdminSavePayload {
  pins: MapPin[]
  metadata: PhotoMetadata
  siteContent: SiteContent
  files?: Array<{ path: string; contentBase64: string }>
  deletedFiles?: string[]
}

export type AdminTab = 'map' | 'galleries' | 'sections'
