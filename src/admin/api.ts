import type { AdminSavePayload } from './types'

export async function checkSession(): Promise<{ authenticated: boolean; isLocal: boolean }> {
  try {
    const res = await fetch('/api/admin/session', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return { authenticated: false, isLocal: false }
    const data = await res.json()
    return { authenticated: Boolean(data.authenticated), isLocal: data.isLocal === true }
  } catch {
    return { authenticated: false, isLocal: false }
  }
}

export async function loginAdmin(password: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    if (res.status === 429) {
      return { success: false, error: 'Too many attempts. Wait three minutes and try again.' }
    }
    const data = await res.json()
    if (!res.ok) {
      return { success: false, error: data.error || 'Authentication rejected' }
    }
    return { success: true }
  } catch (err) {
    return { success: false, error: 'Connection error during authentication' }
  }
}

export async function logoutAdmin(): Promise<void> {
  try {
    await fetch('/api/admin/logout', { method: 'POST' })
  } catch {}
}

export async function saveAdminData(
  payload: AdminSavePayload,
): Promise<{ success: boolean; message?: string; commitSha?: string; isLocal?: boolean }> {
  const res = await fetch('/api/admin/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (res.status === 401) {
    throw new Error('UNAUTHORIZED')
  }

  const data = await res.json()
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save changes')
  }

  return {
    success: true,
    message: data.message || (data.isLocal ? 'Saved locally to repository' : 'Committed to GitHub deployment branch'),
    commitSha: data.commitSha,
    isLocal: data.isLocal,
  }
}
