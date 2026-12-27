/**
 * These endpoints edit files and listen in, so they only answer pages this app
 * served to this machine. Checking both headers keeps other websites out, even
 * ones that point their own domain name at localhost.
 */
export function isLocal(host: string | null | undefined, origin: string | null | undefined) {
  if (!host) return false
  const name = host.replace(/:\d+$/, '')
  if (!['localhost', '127.0.0.1', '[::1]'].includes(name)) return false
  if (!origin) return true
  return URL.canParse(origin) && new URL(origin).host === host
}
