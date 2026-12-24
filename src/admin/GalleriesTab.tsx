import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpToLine, FolderPlus, GripVertical, Image as ImageIcon, Plus, Trash2, Upload } from 'lucide-react'
import { categories as defaultCategories, getPhotosByCategory } from '../data/photography'
import type { CategoryEntry, PhotoMetadata, QueuedUploadFile } from './types'

interface GalleriesTabProps {
  metadata: PhotoMetadata
  onUpdateMetadata: (metadata: PhotoMetadata) => void
  onQueueFileUpload: (file: QueuedUploadFile) => void
}

export function GalleriesTab({
  metadata,
  onUpdateMetadata,
  onQueueFileUpload,
}: GalleriesTabProps) {
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('travel-landscape')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [showAddCategory, setShowAddCategory] = useState(false)
  const addPhotoInputRef = useRef<HTMLInputElement>(null)
  const swapPhotoInputRef = useRef<HTMLInputElement>(null)
  const [draggedFilename, setDraggedFilename] = useState<string | null>(null)
  const [swappingFilename, setSwappingFilename] = useState<string | null>(null)

  // Merge default categories with any custom in metadata
  const categories: CategoryEntry[] = metadata.categories.length > 0
    ? metadata.categories
    : defaultCategories.map((c) => ({ slug: c.slug, folder: c.name, name: c.name }))

  const activeCategory =
    categories.find((c) => c.slug === selectedCategorySlug) || categories[0]

  // Collect photos belonging to activeCategory
  // A photo belongs to this category if:
  // 1) metadata.photos has orderByGallery[activeCategory.slug]
  // 2) or photograph in generated data has category === activeCategory.slug
  const photoEntries = Object.entries(metadata.photos)

  // Build sorted list of photos for activeCategory
  interface DisplayPhoto {
    filename: string
    id: string
    title: string
    description: string
    location?: string
    caption?: string
    order: number
    src?: string
    aspectRatio?: string
  }

  const galleryPhotos: DisplayPhoto[] = []

  // First, map existing photographs
  for (const photo of getPhotosByCategory(activeCategory.slug)) {
    // Older metadata sometimes uses the basename without its numeric order prefix.
    const unprefixedFilename = photo.filename.replace(/^\d+\s*(?:[-_.)]\s*|\s+)(?=.+\.[^.]+$)/, '')
    const filename = !metadata.photos[photo.filename] && metadata.photos[unprefixedFilename]
      ? unprefixedFilename
      : photo.filename
    const meta = metadata.photos[filename]
    galleryPhotos.push({
      filename,
      id: photo.id,
      title: meta?.title || photo.title,
      description: meta?.description || photo.alt,
      location: meta?.location || photo.location,
      caption: meta?.caption || photo.caption,
      order: meta?.orderByGallery?.[activeCategory.slug] ?? photo.order,
      src: photo.thumbnailSrc || photo.src,
      aspectRatio: photo.aspectRatio,
    })
  }

  // Also include any newly added photos from metadata not yet in generated photographs
  for (const [filename, meta] of photoEntries) {
    if (meta.orderByGallery && meta.orderByGallery[activeCategory.slug] !== undefined) {
      if (!galleryPhotos.some((gp) => gp.filename === filename)) {
        galleryPhotos.push({
          filename,
          id: meta.id || filename,
          title: meta.title || filename,
          description: meta.description || '',
          location: meta.location,
          caption: meta.caption,
          order: meta.orderByGallery[activeCategory.slug],
        })
      }
    }
  }

  // Sort by order ascending
  galleryPhotos.sort((a, b) => a.order - b.order)

  const handleReorder = (index: number, targetIndex: number) => {
    if (index === targetIndex || index < 0 || targetIndex < 0 || targetIndex >= galleryPhotos.length) return

    const reordered = [...galleryPhotos]
    const [movedPhoto] = reordered.splice(index, 1)
    reordered.splice(targetIndex, 0, movedPhoto)

    const nextPhotos = { ...metadata.photos }
    reordered.forEach(({ filename }, position) => {
      nextPhotos[filename] = {
        ...nextPhotos[filename],
        orderByGallery: {
          ...nextPhotos[filename]?.orderByGallery,
          [activeCategory.slug]: position + 1,
        },
      }
    })
    onUpdateMetadata({ ...metadata, photos: nextPhotos })
  }

  const handleUpdateField = (filename: string, field: string, value: string) => {
    const current = metadata.photos[filename] || {}
    const nextPhotos = {
      ...metadata.photos,
      [filename]: {
        ...current,
        [field]: value,
      },
    }
    onUpdateMetadata({
      ...metadata,
      photos: nextPhotos,
    })
  }

  const handleRemovePhoto = (filename: string) => {
    const current = metadata.photos[filename]
    if (!current?.orderByGallery) return

    const nextOrder = { ...current.orderByGallery }
    delete nextOrder[activeCategory.slug]

    onUpdateMetadata({
      ...metadata,
      photos: {
        ...metadata.photos,
        [filename]: {
          ...current,
          orderByGallery: nextOrder,
        },
      },
    })
  }

  // Add new photo upload handler
  const handleAddNewPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      const base64Data = (reader.result as string).split(',')[1] || ''
      const previewUrl = reader.result as string
      const sanitizedFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const targetFolder = activeCategory.folder || activeCategory.slug
      const targetPath = `photos/originals/${targetFolder}/${sanitizedFilename}`
      const photoId = `${activeCategory.slug.slice(0, 2)}-${Math.random().toString(36).substring(2, 6)}`
      const nextOrder = (galleryPhotos.at(-1)?.order ?? 0) + 1

      onQueueFileUpload({
        name: sanitizedFilename,
        path: targetPath,
        previewUrl,
        contentBase64: base64Data,
      })

      const nextMetadata: PhotoMetadata = {
        ...metadata,
        photos: {
          ...metadata.photos,
          [sanitizedFilename]: {
            id: photoId,
            title: file.name.replace(/\.[^.]+$/, ''),
            description: `Photograph in ${activeCategory.name || activeCategory.slug}`,
            orderByGallery: {
              ...(metadata.photos[sanitizedFilename]?.orderByGallery || {}),
              [activeCategory.slug]: nextOrder,
            },
          },
        },
      }
      onUpdateMetadata(nextMetadata)
    }
    reader.readAsDataURL(file)
  }

  // Image swap handler
  const handleSwapPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !swappingFilename) return

    const reader = new FileReader()
    reader.onload = () => {
      const base64Data = (reader.result as string).split(',')[1] || ''
      const previewUrl = reader.result as string
      const targetFolder = activeCategory.folder || activeCategory.slug
      const targetPath = `photos/originals/${targetFolder}/${swappingFilename}`

      onQueueFileUpload({
        name: swappingFilename,
        path: targetPath,
        previewUrl,
        contentBase64: base64Data,
      })
      setSwappingFilename(null)
    }
    reader.readAsDataURL(file)
  }

  // Add category handler
  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCategoryName.trim()) return

    const slug = newCategoryName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    if (categories.some((c) => c.slug === slug)) return

    const nextCategories: CategoryEntry[] = [
      ...categories,
      { folder: newCategoryName.trim(), slug, name: newCategoryName.trim() },
    ]

    onUpdateMetadata({
      ...metadata,
      categories: nextCategories,
    })
    setSelectedCategorySlug(slug)
    setNewCategoryName('')
    setShowAddCategory(false)
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
      {/* Category Pills Strip */}
      <div className="mb-8 flex flex-wrap items-center gap-2 border-b border-white/10 pb-4">
        {categories.map((c) => {
          const isActive = c.slug === activeCategory.slug
          return (
            <button
              key={c.slug}
              type="button"
              onClick={() => setSelectedCategorySlug(c.slug)}
              className={`min-h-[44px] px-3.5 py-1.5 text-xs font-sans uppercase tracking-[0.16em] transition-all ${
                isActive
                  ? 'border border-stone bg-white/10 text-stone shadow-sm'
                  : 'border border-white/5 bg-field text-mist hover:border-white/20 hover:text-stone'
              }`}
            >
              {c.name || c.folder || c.slug}
            </button>
          )
        })}

        <button
          type="button"
          onClick={() => setShowAddCategory((prev) => !prev)}
          className="flex min-h-[44px] items-center gap-1 border border-dashed border-white/20 bg-field/50 px-3 py-1.5 text-xs uppercase tracking-wider text-mist hover:border-stone/40 hover:text-stone"
        >
          <FolderPlus size={14} />
          <span>New Category</span>
        </button>
      </div>

      {showAddCategory && (
        <form onSubmit={handleCreateCategory} className="mb-6 flex max-w-md gap-2 border border-white/10 bg-field p-3">
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="New Category Name..."
            className="flex-1 border border-white/10 bg-void px-3 py-1.5 text-xs text-stone focus:outline-none"
          />
          <button
            type="submit"
            className="bg-stone px-3 py-1.5 text-xs uppercase tracking-wider text-ink hover:bg-white"
          >
            Create
          </button>
        </form>
      )}

      {/* Hidden file inputs */}
      <input
        ref={addPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleAddNewPhoto}
        className="hidden"
      />
      <input
        ref={swapPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleSwapPhoto}
        className="hidden"
      />

      {/* Grid Header & Add Photo Action */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="font-serif text-2xl text-stone">{activeCategory.name || activeCategory.folder}</h2>
          <p className="font-mono text-xs text-mist">
            {galleryPhotos.length} photograph{galleryPhotos.length === 1 ? '' : 's'} in collection
          </p>
        </div>

        <button
          type="button"
          onClick={() => addPhotoInputRef.current?.click()}
          className="flex min-h-[44px] items-center gap-2 bg-stone px-4 py-2 text-xs font-semibold uppercase tracking-wider text-ink transition-colors hover:bg-white"
        >
          <Plus size={14} />
          <span>Add Photo to Gallery</span>
        </button>
      </div>

      {/* Reorderable Photo Grid */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {galleryPhotos.map((photo, index) => {
          return (
            <div
              key={photo.filename}
              onDragOver={(event) => {
                if (!draggedFilename || draggedFilename === photo.filename) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
              }}
              onDrop={(event) => {
                if (!draggedFilename) return
                event.preventDefault()
                handleReorder(galleryPhotos.findIndex((item) => item.filename === draggedFilename), index)
                setDraggedFilename(null)
              }}
              className="flex flex-col border border-white/10 bg-field p-4 transition-colors hover:border-white/20"
            >
              {/* Preview with aspect ratio and sequence badge */}
              <div className="relative mb-3 aspect-video w-full overflow-hidden bg-void">
                <span
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', photo.filename)
                    setDraggedFilename(photo.filename)
                  }}
                  onDragEnd={() => setDraggedFilename(null)}
                  className="absolute bottom-2 left-2 z-10 flex size-9 cursor-grab items-center justify-center border border-white/20 bg-void/90 text-stone active:cursor-grabbing"
                  title="Drag onto another photo to reorder"
                >
                  <GripVertical size={16} aria-hidden="true" />
                </span>
                {photo.src ? (
                  <img
                    src={photo.src}
                    alt={photo.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-mist">
                    <ImageIcon size={24} />
                  </div>
                )}
                <span className="absolute left-2 top-2 border border-black/40 bg-void/85 px-2 py-0.5 font-mono text-[0.65rem] text-stone backdrop-blur">
                  #{String(index + 1).padStart(2, '0')}
                </span>
                {photo.aspectRatio && (
                  <span className="absolute right-2 top-2 border border-black/40 bg-void/85 px-1.5 py-0.5 font-mono text-[0.62rem] text-mist backdrop-blur">
                    {photo.aspectRatio}
                  </span>
                )}
              </div>

              {/* Title & Location inputs */}
              <div className="flex-1 space-y-2">
                <div>
                  <label className="block text-[0.65rem] uppercase text-mist">Title</label>
                  <input
                    type="text"
                    value={photo.title}
                    onChange={(e) => handleUpdateField(photo.filename, 'title', e.target.value)}
                    className="w-full border border-white/10 bg-void px-2.5 py-1.5 text-xs text-stone focus:border-stone/40 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[0.65rem] uppercase text-mist">Location</label>
                  <input
                    type="text"
                    value={photo.location || ''}
                    onChange={(e) => handleUpdateField(photo.filename, 'location', e.target.value)}
                    placeholder="e.g. Puget Sound, Washington"
                    className="w-full border border-white/10 bg-void px-2.5 py-1.5 text-xs text-stone focus:border-stone/40 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[0.65rem] uppercase text-mist">Description / Caption</label>
                  <input
                    type="text"
                    value={photo.description || ''}
                    onChange={(e) => handleUpdateField(photo.filename, 'description', e.target.value)}
                    className="w-full border border-white/10 bg-void px-2.5 py-1.5 text-xs text-stone focus:border-stone/40 focus:outline-none"
                  />
                </div>
              </div>

              {/* Card Footer: Reorder buttons, Swap image, Remove */}
              <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleReorder(index, 0)}
                    disabled={index === 0}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center border border-white/10 bg-void text-mist transition-colors hover:text-stone disabled:opacity-20"
                    aria-label="Move photo to top"
                    title="Move to top"
                  >
                    <ArrowUpToLine size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReorder(index, index - 1)}
                    disabled={index === 0}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center border border-white/10 bg-void text-mist transition-colors hover:text-stone disabled:opacity-20"
                    aria-label="Move photo up"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReorder(index, index + 1)}
                    disabled={index === galleryPhotos.length - 1}
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center border border-white/10 bg-void text-mist transition-colors hover:text-stone disabled:opacity-20"
                    aria-label="Move photo down"
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSwappingFilename(photo.filename)
                      swapPhotoInputRef.current?.click()
                    }}
                    className="flex min-h-[36px] items-center gap-1 border border-white/10 bg-void px-2.5 py-1 text-[0.68rem] uppercase tracking-wider text-mist transition-colors hover:text-stone"
                  >
                    <Upload size={12} />
                    <span>Swap</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(photo.filename)}
                    className="flex min-h-[36px] items-center border border-white/10 bg-void px-2 py-1 text-red-400 transition-colors hover:border-red-400/40"
                    aria-label="Remove photo from gallery"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
