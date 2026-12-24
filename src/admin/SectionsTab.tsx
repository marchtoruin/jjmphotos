import { useRef, useState } from 'react'
import { Image as ImageIcon, Upload, User } from 'lucide-react'
import type { SiteContent } from '../data/site'
import { heroPhotograph, photographs, portraitPhotograph } from '../data/photography'
import type { PhotoMetadata, QueuedUploadFile } from './types'

interface SectionsTabProps {
  siteContent: SiteContent
  onUpdateSiteContent: (content: SiteContent) => void
  metadata: PhotoMetadata
  onUpdateMetadata: (metadata: PhotoMetadata) => void
  onQueueFileUpload: (file: QueuedUploadFile) => void
}

export function SectionsTab({
  siteContent,
  onUpdateSiteContent,
  metadata,
  onUpdateMetadata,
  onQueueFileUpload,
}: SectionsTabProps) {
  const portraitInputRef = useRef<HTMLInputElement>(null)
  const heroInputRef = useRef<HTMLInputElement>(null)

  // Local state for multiline bio editing
  const [bioText, setBioText] = useState(siteContent.about.biography.join('\n\n'))

  const handleBioChange = (text: string) => {
    setBioText(text)
    const paragraphs = text
      .split('\n\n')
      .map((p) => p.trim())
      .filter(Boolean)
    onUpdateSiteContent({
      ...siteContent,
      about: {
        ...siteContent.about,
        biography: paragraphs,
      },
    })
  }

  // Handle portrait image swap from library
  const handleSelectPortraitPhoto = (photoId: string) => {
    const nextPhotos = { ...metadata.photos }
    // Unset portrait on all
    for (const key of Object.keys(nextPhotos)) {
      if (nextPhotos[key].portrait) {
        nextPhotos[key] = { ...nextPhotos[key], portrait: false }
      }
    }
    // Set portrait on target
    const targetEntry = Object.entries(nextPhotos).find(
      ([fn, p]) => p.id === photoId || fn.includes(photoId),
    )
    if (targetEntry) {
      nextPhotos[targetEntry[0]] = { ...targetEntry[1], portrait: true }
    } else {
      // Create new entry
      nextPhotos[`${photoId}.jpg`] = { id: photoId, portrait: true }
    }

    onUpdateMetadata({
      ...metadata,
      photos: nextPhotos,
    })
  }

  // Handle hero photo swap from library
  const handleSelectHeroPhoto = (photoId: string) => {
    const nextPhotos = { ...metadata.photos }
    // Unset hero on all
    for (const key of Object.keys(nextPhotos)) {
      if (nextPhotos[key].hero) {
        nextPhotos[key] = { ...nextPhotos[key], hero: false }
      }
    }
    // Set hero on target
    const targetEntry = Object.entries(nextPhotos).find(
      ([fn, p]) => p.id === photoId || fn.includes(photoId),
    )
    if (targetEntry) {
      nextPhotos[targetEntry[0]] = { ...targetEntry[1], hero: true }
    } else {
      nextPhotos[`${photoId}.jpg`] = { id: photoId, hero: true }
    }

    onUpdateMetadata({
      ...metadata,
      photos: nextPhotos,
    })
  }

  // Handle local portrait file upload
  const handleUploadPortrait = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      const base64Data = (reader.result as string).split(',')[1] || ''
      const previewUrl = reader.result as string
      const sanitizedFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const targetPath = `photos/originals/People/${sanitizedFilename}`
      const photoId = `pm-portrait-${Date.now().toString(36)}`

      onQueueFileUpload({
        name: sanitizedFilename,
        path: targetPath,
        previewUrl,
        contentBase64: base64Data,
      })

      const nextPhotos = { ...metadata.photos }
      for (const k of Object.keys(nextPhotos)) {
        if (nextPhotos[k].portrait) {
          nextPhotos[k] = { ...nextPhotos[k], portrait: false }
        }
      }
      nextPhotos[sanitizedFilename] = {
        id: photoId,
        title: 'Portrait of the Photographer',
        description: 'Portrait of the photographer behind JJM Photography',
        location: 'Washington State',
        portrait: true,
      }

      onUpdateMetadata({
        ...metadata,
        photos: nextPhotos,
      })
    }
    reader.readAsDataURL(file)
  }

  // Handle local hero file upload
  const handleUploadHero = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      const base64Data = (reader.result as string).split(',')[1] || ''
      const previewUrl = reader.result as string
      const sanitizedFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const targetPath = `photos/hero/${sanitizedFilename}`

      onQueueFileUpload({
        name: sanitizedFilename,
        path: targetPath,
        previewUrl,
        contentBase64: base64Data,
      })

      // The homepage only uses an image in photos/hero/ when the hero photo names it.
      const heroEntry = Object.entries(metadata.photos).find(([, photo]) => photo.hero)
      if (heroEntry) {
        onUpdateMetadata({
          ...metadata,
          photos: {
            ...metadata.photos,
            [heroEntry[0]]: { ...heroEntry[1], heroCrop: sanitizedFilename },
          },
        })
      }
    }
    reader.readAsDataURL(file)
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8 py-8 px-4 sm:px-6">
      {/* 1. About Section */}
      <section className="border border-white/10 bg-field p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <User size={16} className="text-ember" />
            <h2 className="font-serif text-xl text-stone">About Section</h2>
          </div>
          <span className="font-mono text-[0.68rem] uppercase text-mist">/about</span>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-mist">
              Heading Title
            </label>
            <input
              type="text"
              value={siteContent.about.heading}
              onChange={(e) =>
                onUpdateSiteContent({
                  ...siteContent,
                  about: { ...siteContent.about, heading: e.target.value },
                })
              }
              className="w-full border border-white/10 bg-void px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-mist">
              Biography Copy (separate paragraphs with blank line)
            </label>
            <textarea
              rows={6}
              value={bioText}
              onChange={(e) => handleBioChange(e.target.value)}
              className="w-full border border-white/10 bg-void px-3 py-2 font-serif text-sm leading-relaxed text-stone focus:border-stone/40 focus:outline-none"
            />
          </div>

          {/* Portrait Image Slot */}
          <div className="mt-4 border border-white/5 bg-void/50 p-4">
            <p className="mb-3 font-mono text-xs uppercase tracking-wider text-stone">
              Photographer Portrait Image
            </p>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <img
                src={portraitPhotograph.thumbnailSrc || portraitPhotograph.src}
                alt="Photographer Portrait"
                className="size-20 border border-white/15 object-cover"
              />
              <div className="flex-1 space-y-2">
                <input
                  ref={portraitInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadPortrait}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => portraitInputRef.current?.click()}
                  className="flex min-h-[44px] items-center gap-2 border border-white/15 bg-field px-3 py-1.5 text-xs uppercase tracking-wider text-stone hover:border-stone/40"
                >
                  <Upload size={13} />
                  <span>Upload Replacement Portrait</span>
                </button>

                <select
                  value={portraitPhotograph.id}
                  onChange={(e) => handleSelectPortraitPhoto(e.target.value)}
                  className="w-full border border-white/10 bg-field px-2.5 py-2 font-mono text-xs text-stone focus:outline-none"
                >
                  <option value="">-- Choose from Photographs --</option>
                  {photographs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.id})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Contact & Prints */}
      <section className="border border-white/10 bg-field p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-serif text-xl text-stone">Contact & Prints</h2>
          <span className="font-mono text-[0.68rem] uppercase text-mist">/contact</span>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-mist">
              Inquiry Email Address
            </label>
            <input
              type="email"
              value={siteContent.contact.email}
              onChange={(e) =>
                onUpdateSiteContent({
                  ...siteContent,
                  contact: { ...siteContent.contact, email: e.target.value },
                })
              }
              className="w-full border border-white/10 bg-void px-3 py-2 font-mono text-xs text-stone focus:border-stone/40 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs uppercase tracking-wider text-mist">
                Instagram Handle
              </label>
              <input
                type="text"
                value={siteContent.contact.instagramHandle}
                onChange={(e) =>
                  onUpdateSiteContent({
                    ...siteContent,
                    contact: { ...siteContent.contact, instagramHandle: e.target.value },
                  })
                }
                className="w-full border border-white/10 bg-void px-3 py-2 font-mono text-xs text-stone focus:border-stone/40 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs uppercase tracking-wider text-mist">
                Instagram Profile URL
              </label>
              <input
                type="url"
                value={siteContent.contact.instagramUrl}
                onChange={(e) =>
                  onUpdateSiteContent({
                    ...siteContent,
                    contact: { ...siteContent.contact, instagramUrl: e.target.value },
                  })
                }
                className="w-full border border-white/10 bg-void px-3 py-2 font-mono text-xs text-stone focus:border-stone/40 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3. Homepage Hero */}
      <section className="border border-white/10 bg-field p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <ImageIcon size={16} className="text-ember" />
            <h2 className="font-serif text-xl text-stone">Homepage Hero & Intro</h2>
          </div>
          <span className="font-mono text-[0.68rem] uppercase text-mist">/</span>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-mist">
              Tagline Statement
            </label>
            <input
              type="text"
              value={siteContent.home.statement}
              onChange={(e) =>
                onUpdateSiteContent({
                  ...siteContent,
                  home: { ...siteContent.home, statement: e.target.value },
                })
              }
              className="w-full border border-white/10 bg-void px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-mist">
              Introduction Paragraph
            </label>
            <textarea
              rows={3}
              value={siteContent.home.introduction}
              onChange={(e) =>
                onUpdateSiteContent({
                  ...siteContent,
                  home: { ...siteContent.home, introduction: e.target.value },
                })
              }
              className="w-full border border-white/10 bg-void px-3 py-2 text-xs leading-relaxed text-stone focus:border-stone/40 focus:outline-none"
            />
          </div>

          {/* Hero Photo Preview & Selection */}
          <div className="mt-4 border border-white/5 bg-void/50 p-4">
            <p className="mb-3 font-mono text-xs uppercase tracking-wider text-stone">
              Homepage Hero Photograph ({heroPhotograph.title})
            </p>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <img
                src={heroPhotograph.thumbnailSrc || heroPhotograph.src}
                alt={heroPhotograph.title}
                className="h-20 w-32 border border-white/15 object-cover"
              />
              <div className="flex-1 space-y-2">
                <input
                  ref={heroInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadHero}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => heroInputRef.current?.click()}
                  className="flex min-h-[44px] items-center gap-2 border border-white/15 bg-field px-3 py-1.5 text-xs uppercase tracking-wider text-stone hover:border-stone/40"
                >
                  <Upload size={13} />
                  <span>Upload Replacement Hero Crop</span>
                </button>

                <select
                  value={heroPhotograph.id}
                  onChange={(e) => handleSelectHeroPhoto(e.target.value)}
                  className="w-full border border-white/10 bg-field px-2.5 py-2 font-mono text-xs text-stone focus:outline-none"
                >
                  <option value="">-- Choose Hero from Photographs --</option>
                  {photographs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.id})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
