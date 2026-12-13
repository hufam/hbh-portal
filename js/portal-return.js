// Reuse only the ordinary portal of the same company that opened this tab.
// Never navigate or focus a maintenance portal in place of a company portal.
export function matchingPortal(opener, target) {
  try {
    if (!opener || opener.closed) return false
    const current = new URL(opener.location.href)
    const expected = new URL(target.href)
    const root = new URL('./', expected)
    const company = expected.searchParams.get('company')
    return Boolean(company && current.origin === expected.origin &&
      (current.pathname === expected.pathname || current.pathname === root.pathname) &&
      current.searchParams.get('company')?.trim().toUpperCase() === company &&
      current.searchParams.get('support') !== '1')
  } catch { return false }
}
export function returnToCompanyPortal(target, onCloseBlocked = () => {}) {
  if (matchingPortal(window.opener, target)) {
    try { window.opener.focus() } catch { /* browser may limit tab focus */ }
    // A close request may complete asynchronously. Never navigate this tab to
    // a second portal just because window.closed is not immediately true.
    try { window.close() } catch {}
    window.setTimeout(() => {
      if (!window.closed) onCloseBlocked('기존 포털 탭으로 돌아가고 현재 탭을 닫아 주십시오.')
    }, 350)
    return 'reuse'
  }
  // Standalone entry or the original portal has already been closed.
  window.location.replace(target.href)
  return 'restore'
}
