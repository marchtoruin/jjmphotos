import { useEffect, useState } from 'react'
import { Cloud, Save } from 'lucide-react'
import initialPins from '../data/mapPins.json'
import type { MapPin } from '../data/mapTypes'
import initialMetadata from '../../photos/metadata.json'
import { siteContent as initialSiteContent, type SiteContent } from '../data/site'
import { Seo } from '../components/Seo'
import { AdminHeader } from './AdminHeader'
import { checkSession, loginAdmin, logoutAdmin, saveAdminData } from './api'
import { GalleriesTab } from './GalleriesTab'
import { LoginCard } from './LoginCard'
import { MapTab } from './MapTab'
import { SectionsTab } from './SectionsTab'
import type { AdminTab, PhotoMetadata, QueuedUploadFile } from './types'

export function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null)
  const [isLocal, setIsLocal] = useState(false)
  const [activeTab, setActiveTab] = useState<AdminTab>('map')

  // Working state
  const [pins, setPins] = useState<MapPin[]>(initialPins as MapPin[])
  const [metadata, setMetadata] = useState<PhotoMetadata>(initialMetadata as unknown as PhotoMetadata)
  const [siteContent, setSiteContent] = useState<SiteContent>(initialSiteContent)
  const [queuedFiles, setQueuedFiles] = useState<QueuedUploadFile[]>([])

  // Tracking dirty state
  const [unsavedCount, setUnsavedCount] = useState(0)

  // Status & notifications
  const [isSaving, setIsSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Check auth session on load
  useEffect(() => {
    checkSession().then((session) => {
      setIsLocal(session.isLocal)
      setIsAuthenticated(session.authenticated)
    })
  }, [])

  const handleLogin = async (password: string) => {
    const res = await loginAdmin(password)
    if (res.success) {
      setIsAuthenticated(true)
    }
    return res
  }

  const handleLogout = async () => {
    await logoutAdmin()
    setIsAuthenticated(false)
  }

  const handleUpdatePins = (newPins: MapPin[]) => {
    setPins(newPins)
    setUnsavedCount((c) => c + 1)
  }

  const handleUpdateMetadata = (newMetadata: PhotoMetadata) => {
    setMetadata(newMetadata)
    setUnsavedCount((c) => c + 1)
  }

  const handleUpdateSiteContent = (newContent: SiteContent) => {
    setSiteContent(newContent)
    setUnsavedCount((c) => c + 1)
  }

  const handleQueueFileUpload = (file: QueuedUploadFile) => {
    setQueuedFiles((prev) => [...prev.filter((f) => f.path !== file.path), file])
    setUnsavedCount((c) => c + 1)
  }

  const handleSaveAndPublish = async () => {
    setIsSaving(true)
    setStatusMessage(null)

    try {
      const res = await saveAdminData({
        pins,
        metadata,
        siteContent,
        files: queuedFiles.map((f) => ({
          path: f.path,
          contentBase64: f.contentBase64,
        })),
      })

      setIsSaving(false)
      setUnsavedCount(0)
      setQueuedFiles([])

      const successDetail = res.commitSha
        ? `Commit: ${res.commitSha.slice(0, 7)} — Netlify rebuild triggered`
        : res.message || 'Saved successfully'

      setStatusMessage({
        type: 'success',
        text: `✓ ${successDetail}`,
      })

      setTimeout(() => setStatusMessage(null), 8000)
    } catch (err: any) {
      setIsSaving(false)
      if (err.message === 'UNAUTHORIZED') {
        setIsAuthenticated(false)
        setStatusMessage({
          type: 'error',
          text: 'Session expired or invalid. Please re-authenticate.',
        })
      } else {
        setStatusMessage({
          type: 'error',
          text: err.message || 'Save failed. Check server logs.',
        })
      }
    }
  }

  // Loading state
  if (isAuthenticated === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-void text-stone">
        <Seo title="Studio Admin — JJM Photography" description="Studio administration" noindex={true} />
        <div className="font-mono text-xs text-mist animate-pulse">Checking credentials...</div>
      </div>
    )
  }

  // Unauthenticated: Login View
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-void text-stone">
        <Seo title="Studio Admin — JJM Photography" description="Studio administration" noindex={true} />
        <LoginCard onLogin={handleLogin} />
      </div>
    )
  }

  // Authenticated Admin Shell
  return (
    <div className="min-h-screen bg-void text-stone pb-16 md:pb-0">
      <Seo title="Studio Admin — JJM Photography" description="Studio administration" noindex={true} />

      {/* Global Header */}
      <AdminHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unsavedCount={unsavedCount}
        isSaving={isSaving}
        onSave={handleSaveAndPublish}
        isLocal={isLocal}
        onLogout={handleLogout}
      />

      {/* Status banner */}
      {statusMessage && (
        <div
          className={`px-4 py-2 text-center font-mono text-xs transition-all ${
            statusMessage.type === 'success'
              ? 'border-b border-emerald-500/20 bg-emerald-950/40 text-emerald-300'
              : 'border-b border-ember/40 bg-ember/20 text-red-300'
          }`}
          role="status"
        >
          {statusMessage.text}
        </div>
      )}

      {/* Active Tab Content */}
      <main>
        {activeTab === 'map' && (
          <MapTab
            pins={pins}
            onUpdatePins={handleUpdatePins}
            metadata={metadata}
            onUpdateMetadata={handleUpdateMetadata}
            onQueueFileUpload={handleQueueFileUpload}
          />
        )}

        {activeTab === 'galleries' && (
          <GalleriesTab
            metadata={metadata}
            onUpdateMetadata={handleUpdateMetadata}
            onQueueFileUpload={handleQueueFileUpload}
          />
        )}

        {activeTab === 'sections' && (
          <SectionsTab
            siteContent={siteContent}
            onUpdateSiteContent={handleUpdateSiteContent}
            metadata={metadata}
            onUpdateMetadata={handleUpdateMetadata}
            onQueueFileUpload={handleQueueFileUpload}
          />
        )}
      </main>

      {/* Mobile Bottom Dock (< 768px) */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-between border-t border-white/10 bg-field/95 px-4 backdrop-blur-md md:hidden">
        <div className="flex items-center gap-2 font-mono text-xs">
          {unsavedCount > 0 ? (
            <span className="flex items-center gap-1.5 text-ember">
              <span className="size-2 rounded-full bg-ember animate-pulse" />
              <span>{unsavedCount} unsaved</span>
            </span>
          ) : (
            <span className="text-stone/60">Synced</span>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveAndPublish}
          disabled={isSaving || unsavedCount === 0}
          className="flex min-h-[44px] items-center gap-2 bg-stone px-4 py-2 text-xs font-semibold uppercase tracking-wider text-ink transition-all hover:bg-white active:scale-95 disabled:opacity-40"
        >
          {isSaving ? <Cloud size={14} className="animate-spin" /> : <Save size={14} />}
          <span>{isSaving ? 'Saving...' : isLocal ? 'Save Changes' : 'Save & Publish'}</span>
        </button>
      </div>
    </div>
  )
}
