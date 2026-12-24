import { useState } from 'react'
import { Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react'

interface LoginCardProps {
  onLogin: (password: string) => Promise<{ success: boolean; error?: string }>
}

export function LoginCard({ onLogin }: LoginCardProps) {
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password.trim() || isSubmitting) return

    setIsSubmitting(true)
    setError(null)
    const res = await onLogin(password)
    setIsSubmitting(false)

    if (!res.success) {
      setError(res.error || 'Invalid credentials. Access rejected.')
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center p-4">
      <div className="w-full max-w-md border border-white/10 bg-field p-8 shadow-2xl">
        <div className="mb-6">
          <p className="eyebrow tracking-[0.2em] text-mist">Authorized Session Required</p>
          <h1 className="mt-2 font-serif text-3xl font-normal text-stone">Studio Administration</h1>
          <p className="mt-2 text-xs text-mist">
            Restricted entry. Server-side signature verified before write operations.
          </p>
        </div>

        {error && (
          <div
            className="mb-6 flex items-start gap-3 border border-ember/40 bg-ember/15 p-3.5 text-xs text-stone"
            role="alert"
          >
            <ShieldAlert size={16} className="mt-0.5 shrink-0 text-red-400" />
            <p>{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="admin-password"
              className="mb-2 block text-xs uppercase tracking-[0.2em] text-mist"
            >
              Master Password
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                required
                autoComplete="current-password"
                className="w-full border border-white/10 bg-void px-3.5 py-2.5 font-mono text-sm text-stone placeholder-stone/30 transition-colors focus:border-stone/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-mist hover:text-stone"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !password.trim()}
            className="flex w-full items-center justify-center gap-2 bg-stone py-2.5 text-xs font-semibold uppercase tracking-[0.2em] text-ink transition-all hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Lock size={14} />
            {isSubmitting ? 'Authenticating...' : 'Authorize Session'}
          </button>
        </form>
      </div>
    </div>
  )
}
