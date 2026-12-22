// ADMIN md_module is the only source of menu metadata.
export function buildMenuRows(data, companyId, supportMode = false, supportRequest = '') {
  return data.filter(r => !supportMode || r.module_code !== 'employee')
    .sort((a,b) => (a.display_order ?? 999) - (b.display_order ?? 999) || a.module_code.localeCompare(b.module_code))
    .map((r,i) => {
      let url = null
      if (r.dev_status === 'COMPLETED' && r.web_url) {
        try {
          const candidate = new URL(r.web_url)
          // Current HBH deployment origin only; never forward support context to other hosts.
          if (candidate.origin === 'https://hufam.github.io' && !candidate.username && !candidate.password) {
            candidate.searchParams.set('module', r.module_code)
            candidate.searchParams.set('company', String(companyId))
            candidate.searchParams.delete('support')
            candidate.searchParams.delete('request')
            if (supportMode) {
              candidate.searchParams.set('support', '1')
              candidate.searchParams.set('request', supportRequest)
            }
            url = candidate.href
          }
        } catch { /* invalid URL remains disabled */ }
      }
      return {menu_id:i, menu_code:r.module_code, menu_name:r.module_name,
        web_group:r.category || '미분류', web_url:url, web_enabled_yn:url ? 'Y' : 'N',
        web_sort_order:r.display_order ?? 999}
    })
}
