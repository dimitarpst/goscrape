export function normalizeAppPath(path: string) {
  const raw = path.startsWith("http") ? new URL(path).pathname + new URL(path).search : path
  const url = new URL(raw.startsWith("/") ? raw : `/${raw}`, "http://local")

  const sorted = [...url.searchParams.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )
  const search = sorted.length
    ? `?${new URLSearchParams(sorted).toString()}`
    : ""

  return `${url.pathname}${search}`
}

export function isSameAppDestination(current: string, target: string) {
  const currentPath = normalizeAppPath(current)
  const targetPath = normalizeAppPath(target)

  if (currentPath === targetPath) return true

  const currentUrl = new URL(currentPath, "http://local")
  const targetUrl = new URL(targetPath, "http://local")

  if (currentUrl.pathname !== targetUrl.pathname) return false

  if (currentUrl.pathname === "/market") {
    return (
      currentUrl.searchParams.get("gameId") ===
      targetUrl.searchParams.get("gameId")
    )
  }

  if (currentUrl.pathname.startsWith("/seller/")) {
    return (
      currentUrl.pathname === targetUrl.pathname &&
      currentUrl.searchParams.get("gameId") ===
        targetUrl.searchParams.get("gameId")
    )
  }

  return false
}
