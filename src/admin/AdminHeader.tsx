import { Cloud, EyeOff, LogOut, Save } from 'lucide-react'
import type { AdminTab } from './types'

interface AdminHeaderProps {
  activeTab: AdminTab
  onSelectTab: (tab: AdminTab) => void
  unsavedCount: number
  isSaving: boolean
  onSave: () => void
  isLocal: boolean
  onLogout: () => void
}

export function AdminHeader({
  activeTab,
  onSelectTab,
  unsavedCount,
  isSaving,
  onSave,
  isLocal,
  onLogout,
}: AdminHeaderProps) {
  return (
    <header className="sticky top-0 z-50 h-14 border-b border-white/10 bg-void/90 backdrop-blur-md">
      <div className="flex h-full w-full items-center justify-between px-4 sm:px-6">
        {/* Left: Brand + unlinked noindex pill */}
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs font-medium tracking-wider text-stone">
            JJM // STUDIO ADMIN
          </span>
          <span className="inline-flex items-center gap-1 border border-white/10 bg-field px-2 py-0.5 text-[0.62rem] font-mono uppercase text-mist">
            <EyeOff size={10} />
            noindex
          </span>
        </div>

        {/* Center: Segmented nav switches */}
        <nav className="flex items-center gap-1 border border-white/10 bg-field p-0.5" aria-label="Admin Navigation">
          {(
            [
              { id: 'map', label: 'Map Pins' },
              { id: 'galleries', label: 'Galleries' },
              { id: 'sections', label: 'Sections' },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`min-h-[32px] px-3.5 py-1 text-xs font-sans uppercase tracking-[0.16em] transition-colors ${
                  isActive
                    ? 'border border-white/15 bg-void text-stone shadow-sm'
                    : 'text-mist hover:text-stone'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </nav>

        {/* Right: Unsaved status, Save button, Logout */}
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 text-xs sm:flex">
            {unsavedCount > 0 ? (
              <span className="flex items-center gap-1.5 text-ember">
                <span className="size-2 rounded-full bg-ember animate-pulse" />
                <span className="font-mono">{unsavedCount} unsaved</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-stone/60">
                <span className="size-1.5 rounded-full bg-stone/40" />
                <span className="font-mono text-[0.7rem]">Synced</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onSave}
            disabled={isSaving || unsavedCount === 0}
            className="hidden items-center gap-1.5 bg-stone px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-ink transition-all hover:bg-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:flex"
            aria-label={isLocal ? 'Save Changes' : 'Save and Publish to production'}
          >
            {isSaving ? <Cloud size={13} className="animate-spin" /> : <Save size={13} />}
            {isSaving ? 'Saving...' : isLocal ? 'Save Changes' : 'Save & Publish'}
          </button>

          {!isLocal && <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1 text-xs text-mist transition-colors hover:text-stone"
            aria-label="Log out"
          >
            <LogOut size={14} />
            <span className="hidden md:inline">Logout</span>
          </button>}
        </div>
      </div>
    </header>
  )
}
