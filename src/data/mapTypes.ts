export interface MapPin {
  id: string
  title: string
  location: string
  lat: number
  lng: number
  date: string
  lens?: string | null
  filmStock?: string | null
  note: string
  photoId?: string | null
  frameTitle?: string | null
  isFerry?: boolean
}
