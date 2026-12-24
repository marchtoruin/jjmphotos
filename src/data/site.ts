import siteContentJson from './siteContent.json'

export interface SiteContent {
  name: string
  domain: string
  home: {
    statement: string
    introduction: string
  }
  about: {
    heading: string
    biography: string[]
  }
  contact: {
    email: string
    instagramUrl: string
    instagramHandle: string
  }
}

export const siteContent: SiteContent = siteContentJson
