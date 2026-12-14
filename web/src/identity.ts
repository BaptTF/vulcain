export type Session = {
  mode: 'local' | 'oidc'
  user: { id: string; name: string; email?: string } | null
  until?: number
  marker?: string
}

export let identity: Session = { mode: 'local', user: null }

export function storageKey(key: string) {
  return identity.user ? `vulcain.${identity.user.id}.${key}` : `vulcain.${key}`
}

export function withReference(message: string, id: string | null) {
  return id && /^[0-9a-f]{16}$/.test(id) ? `${message} Réf. ${id}` : message
}

export async function checkSession(): Promise<Session> {
  const response = await fetch('/api/session', { cache: 'no-store' })
  if (!response.ok) throw new Error('Service indisponible.')
  return response.json()
}

export async function startSession() {
  identity = await checkSession()
  return identity
}

export function sessionFetch(input: RequestInfo | URL, init?: RequestInit) {
  const headers = new Headers(init?.headers)
  if (identity.marker) headers.set('x-vulcain-session', identity.marker)
  return fetch(input, { ...init, headers }).then(res => {
    if (res.status === 401 && identity.user) window.dispatchEvent(new Event('vulcain:expired'))
    return res
  })
}

export function connect(path: string) {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  const socket = new WebSocket(`${protocol}://${location.host}${path}`, identity.marker)
  socket.addEventListener('close', e => {
    if (e.code === 4001) window.dispatchEvent(new Event('vulcain:expired'))
  })
  return socket
}
