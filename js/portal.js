// HBH ERP WEB ERP 통합 포털 V2 — Supabase Auth + DB 메뉴
// 기존 업무별 고정 탭 이름을 유지합니다.
window.name = new URLSearchParams(location.search).get('support') === '1' ? 'hbh_support_'+(new URLSearchParams(location.search).get('request')||'').replace(/[^a-zA-Z0-9_]/g,'_') : 'next_erp_portal'
// 비밀번호관리의 복귀 요청에만 응답합니다. 메뉴 실행/탭 관리에는 영향이 없습니다.
if (window.name === 'next_erp_portal' && typeof BroadcastChannel !== 'undefined') {
  const portalReturnChannel = new BroadcastChannel('next_erp_portal_return')
  portalReturnChannel.onmessage = event => {
    const { type, requestId } = event.data || {}
    if (!requestId) return
    if (type === 'FIND_PORTAL') {
      portalReturnChannel.postMessage({ type: 'PORTAL_PRESENT', requestId })
    } else if (type === 'FOCUS_PORTAL') {
      window.focus() // 브라우저 정책에 따라 탭 활성화가 제한될 수 있습니다.
    }
  }
}
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js'
import { mountAccountPopup } from './account-popup.js?v=20261213-32'
import { mountSupportApproval } from './support-approval.js?v=20261213-33'
import { buildMenuRows } from './menu-config.js?v=20261222-admin-v1'
let selectedCompany = null
let portalUserId = null
const requestedCompany = (new URLSearchParams(location.search).get('company') || '').trim().toUpperCase()
const supportMode = new URLSearchParams(location.search).get('support') === '1'
const supportRequest = new URLSearchParams(location.search).get('request') || ''
const validSupportRequest = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(supportRequest)
let supportTimer, supportChecking = false, supportGeneration = 0
const supportBanner = document.querySelector('#portal-support-banner')
function displaySupportBanner(company) {
  supportBanner.hidden = !supportMode || !company
  supportBanner.textContent = supportBanner.hidden ? '' : `유지보수 · ${company.user_role==='SUPPORT_WRITE'?'업무 수정':'조회 전용 (저장 차단)'} · ${new Date(company.expires_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})} 만료`
  supportBanner.dataset.request = supportBanner.hidden ? '' : supportRequest
}
// Notification only: receiving pages must independently verify DB state.
function notifySupportChange() {
  try { const channel = new BroadcastChannel('hbh_support_changed_v1'); channel.postMessage({type:'SUPPORT_CHANGED'}); channel.close() } catch {}
}
function closeOpenedTabs() {
  for (const tab of openedTabs.values()) { try { if (!tab.closed) tab.close() } catch {} }
  openedTabs.clear()
}
function supportRow(rows) {
  return validSupportRequest && scopedCode && (rows || []).find(c => c.request_id === supportRequest && c.company_code === scopedCode && ['SUPPORT_READ','SUPPORT_WRITE'].includes(c.user_role) && Date.parse(c.expires_at) > Date.now())
}
function lockSupport(message) { closeOpenedTabs(); showLogin(message) }
async function checkSupport() {
  if (!supportMode || !authenticated || supportChecking) return false
  const generation = supportGeneration, company = selectedCompany
  if (!company) return false
  if (Date.parse(company.expires_at) <= Date.now()) { lockSupport('유지보수 허용기간이 만료되었습니다.'); return false }
  supportChecking = true
  try {
    const {data,error} = await client.rpc('rpc_support_company_list')
    if (generation !== supportGeneration || !authenticated) return false
    const current = !error && supportRow(data)
    if (!current || String(current.company_id)!==String(company.company_id) || current.user_role!==company.user_role) { lockSupport('유지보수 권한이 종료되었거나 확인할 수 없습니다.'); return false }
    return true
  } catch { if(generation===supportGeneration)lockSupport('유지보수 권한을 확인할 수 없습니다.'); return false }
  finally { supportChecking = false }
}
window.addEventListener('focus',()=>{if(supportMode)void checkSupport()})
const validCompany = /^[A-Z0-9]{1,64}$/.test(requestedCompany)
const scopedCode = validCompany ? requestedCompany : ''
let publicCompanyName = ''
const companyLoginKey = 'next_erp_login_company_code'
async function lookupCompanyName() {
  if (!scopedCode) return
  const {data,error} = await client.rpc('rpc_portal_company_name',{p_company_code:scopedCode})
  if (!error && typeof data === 'string') publicCompanyName = data
}

const root = document.querySelector('#groups')
const authPanel = document.querySelector('#auth-panel')
const status = document.querySelector('#portal-status')
const logoutButton = document.querySelector('#logout-button')
const passwordChangeButton = document.querySelector('#password-change-button')
const supportApprovalButton = document.querySelector('#support-approval-button')
let supportCountGeneration = 0
let supportCountExpiryTimer = null
function hideSupportApprovalButton() {
  clearTimeout(supportCountExpiryTimer); supportCountExpiryTimer = null
  supportApprovalButton.hidden = true
  supportApprovalButton.textContent = '유지보수관리'
}
function isOpenSupportRequest(row, now = Date.now()) {
  if (row.status === 'PENDING') return true
  if (!['APPROVED', 'ACTIVE'].includes(row.status)) return false
  const expires = Date.parse(row.expires_at)
  return Number.isFinite(expires) && expires > now
}
function applySupportCount(rows, company, uid) {
  clearTimeout(supportCountExpiryTimer); supportCountExpiryTimer = null
  if (!authenticated || supportMode || selectedCompany !== company || portalUserId !== uid || company.user_role !== 'ADMIN') {
    hideSupportApprovalButton(); return
  }
  const now = Date.now()
  const open = rows.filter(row => isOpenSupportRequest(row, now))
  const pending = open.filter(row => row.status === 'PENDING').length
  supportApprovalButton.textContent = pending ? `유지보수관리 (${pending})` : '유지보수관리'
  supportApprovalButton.hidden = open.length === 0
  const deadlines = open.filter(row => row.status !== 'PENDING').map(row => Date.parse(row.expires_at))
  if (deadlines.length) {
    supportCountExpiryTimer = setTimeout(() => {
      applySupportCount(rows, company, uid)
      void refreshSupportCount()
    }, Math.min(2147483647, Math.max(1, Math.min(...deadlines) - now + 10)))
  }
}
async function refreshSupportCount() {
  const generation = ++supportCountGeneration
  const company = selectedCompany, uid = portalUserId
  const current = () => generation === supportCountGeneration && selectedCompany === company && portalUserId === uid && authenticated && !supportMode
  if (!authenticated || supportMode || company?.user_role !== 'ADMIN' || !uid) { hideSupportApprovalButton(); return }
  try {
    const auth = await client.auth.getUser()
    if (!current()) return
    if (auth.error || auth.data?.user?.id !== uid) { hideSupportApprovalButton(); return }
    const identity = await client.rpc('rpc_my_company_list')
    if (!current()) return
    if (identity.error || !Array.isArray(identity.data) || !identity.data.some(c => String(c.company_id) === String(company.company_id) && c.company_code === company.company_code && c.user_role === 'ADMIN')) {
      hideSupportApprovalButton(); return
    }
    const {data,error} = await client.rpc('rpc_support_request_query',{p_company_id:company.company_id})
    if (!current()) return
    if (error || !Array.isArray(data) || data.some(r => String(r.company_id) !== String(company.company_id))) { hideSupportApprovalButton(); return }
    applySupportCount(data, company, uid)
  } catch { if (current()) hideSupportApprovalButton() }
}
window.addEventListener('focus',()=>{void refreshSupportCount()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshSupportCount()})
setInterval(()=>{if(!document.hidden)void refreshSupportCount()},30000)
// A notification is only a refresh signal; the DB remains the source of truth.
if (typeof BroadcastChannel !== 'undefined') {
  try {
    const supportCountChannel = new BroadcastChannel('hbh_support_changed_v1')
    supportCountChannel.onmessage = event => { if (event.data?.type === 'SUPPORT_CHANGED') void refreshSupportCount() }
  } catch {}
}
const userLabel = document.querySelector('#user-label')
const openedTabs = new Map()
const operationGuideButton=document.querySelector('#operation-guide-button')
operationGuideButton.addEventListener('click',()=>{
 if(!authenticated||!selectedCompany)return
 if(supportMode&&Date.parse(selectedCompany.expires_at)<=Date.now()){lockSupport('유지보수 허용기간이 만료되었습니다.');return}
 const url=new URL('./operation-guide.html',location.href);url.searchParams.set('company',selectedCompany.company_id);url.searchParams.set('code',selectedCompany.company_code);if(supportMode){url.searchParams.set('support','1');url.searchParams.set('request',supportRequest)}
 const name='hbh_operation_guide_'+selectedCompany.company_id+(supportMode?'_'+supportRequest:'');const tab=window.open(url.href,name);if(tab){openedTabs.set(name,tab);tab.focus()}else setStatus('팝업 차단 설정을 확인하십시오.',true)
})
let client
let authenticated = false
const definitions=[['odashboard','operation','업무 Dashboard'],['mdashboard','management','경영 Dashboard']];
const frames=document.querySelector('#dashboard-frames'),placeholder=document.querySelector('#dashboard-placeholder');
const frameMap=new Map(definitions.map(([id,key])=>[id,document.querySelector(`#dashboard-${key}-frame`)]));
let dashboards=new Map(),selected=new Set(),choices=new Map();
const version=Date.now().toString(36);
function clearDashboards() {
  for (const frame of frameMap.values()) {
    frame.hidden = true
    frame.removeAttribute('src')
  }
  dashboards.clear(); selected.clear(); choices.clear()
  frames.hidden = true
  placeholder.hidden = false
  placeholder.textContent = 'Dashboard를 준비하고 있습니다.'
}
function renderDashboards() {
  if (!authenticated) return
  frames.hidden = !selected.size
  frames.classList.toggle('dual', selected.size === 2)
  placeholder.hidden = !!selected.size
  placeholder.textContent = '접근 가능한 Dashboard가 없습니다.'
  for (const [id, frame] of frameMap) {
    const row = dashboards.get(id), show = !!row && selected.has(id)
    frame.hidden = !show
    if (!row) frame.removeAttribute('src')
    if (show) {
      const url = new URL(row.web_url)
      url.searchParams.set('_portal_v', version)
      if (frame.getAttribute('src') !== url.href) frame.src = url.href
    }
    const choice = choices.get(id)
    if (choice) {
      choice.checked = show
      choice.disabled = show && selected.size === 1
    }
  }
}
function setDashboards(rows) {
  dashboards = new Map(rows.filter(r => frameMap.has(r.menu_code) && r.web_enabled_yn === 'Y').map(r => [r.menu_code, r]))
  selected = new Set([...selected].filter(id => dashboards.has(id)))
  if (!selected.size && dashboards.size) selected.add(dashboards.has('odashboard') ? 'odashboard' : 'mdashboard')
  choices.clear()
  if (dashboards.size) {
    const section = document.createElement('details')
    section.className = 'group dashboard-group'
    section.open = true
    const heading = document.createElement('summary')
    heading.textContent = dashboards.values().next().value.web_group
    section.append(heading)
    const list = document.createElement('div')
    list.className = 'items'
    for (const [id, row] of dashboards) {
      const label = row.menu_name
      const wrapper = document.createElement('label')
      wrapper.className = 'dashboard-choice'
      const choice = document.createElement('input')
      choice.type = 'checkbox'
      choice.addEventListener('change', () => {
        if (!authenticated) return
        if (choice.checked) selected.add(id)
        else if (selected.size > 1) selected.delete(id)
        renderDashboards()
      })
      wrapper.append(choice, document.createTextNode(label))
      list.append(wrapper)
      choices.set(id, choice)
    }
    if (dashboards.size > 1) {
      const hint = document.createElement('small')
      hint.className = 'dashboard-choice-hint'
      hint.textContent = '복수 선택 가능'
      list.append(hint)
    }
    section.append(list)
    root.append(section)
  }
  renderDashboards()
}
const workspace=document.querySelector('.portal-workspace'),expand=document.querySelector('#sidebar-expand'),collapse=document.querySelector('#sidebar-collapse'),toolbar=document.querySelector('.workspace-toolbar');
function setSidebar(collapsed){workspace.classList.toggle('sidebar-collapsed',collapsed);toolbar.hidden=!collapsed;expand.hidden=!collapsed;expand.setAttribute('aria-expanded',String(!collapsed));}
collapse.addEventListener('click',()=>setSidebar(true));expand.addEventListener('click',()=>setSidebar(false));


function setStatus(message, isError = false) {
  status.textContent = message
  status.classList.toggle('error', isError)
}
function updateMode() {
  const mode = document.querySelector('#mode')
  if (mode) mode.textContent = ''
}
window.addEventListener('resize', updateMode)
updateMode()


function showLogin(message = '') {
  authenticated = false
  operationGuideButton.hidden=true
  closeOpenedTabs()
  portalUserId = null
  closeSupportApproval(false)
  closeAccountPopup(false)
  ++supportGeneration; clearInterval(supportTimer); supportTimer = undefined
  displaySupportBanner(null)
  clearDashboards();document.body.classList.remove('portal-ready');
  selectedCompany = null
  root.replaceChildren()
  document.querySelector('#portal-content').hidden = true
  logoutButton.hidden = true
  passwordChangeButton.hidden = true
  hideSupportApprovalButton()
  ++supportCountGeneration
  userLabel.textContent = ''
  document.querySelector('#company-select').hidden = true
  document.title = publicCompanyName || 'HBH ERP'
  document.querySelector('#portal-company-name').textContent = publicCompanyName || 'HBH ERP'
  authPanel.hidden = false
  if (supportMode) { authPanel.textContent = message || '시스템관리에서 ERP 접속을 다시 실행하십시오.'; return }
  authPanel.innerHTML = `
    <div class="login-card">
      <div class="login-brand">HBH ERP</div>
      <h2>ERP 로그인</h2>
      <p>${scopedCode ? "등록된 사번으로 로그인하십시오." : "등록된 회사코드와 사번으로 로그인하십시오."}</p>
      <form id="login-form">
        ${scopedCode ? '<h3 id="login-company-name"></h3>' : `<label for="login-company">회사코드</label>
        <input id="login-company" type="text" maxlength="64" autocapitalize="characters" autocomplete="organization" required>`}
        <label for="login-id">사번</label>
        <input id="login-id" type="text" maxlength="64" autocapitalize="characters" autocomplete="username" required>
        <label for="login-password">비밀번호</label>
        <input id="login-password" type="password" autocomplete="current-password" required>
        <button type="submit" id="login-button">로그인</button>
        <div class="password-entry"><a href="./password.html?mode=reset" target="next_erp_password_reset" rel="noopener">비밀번호관리</a></div>
        <div id="login-message" role="alert"></div>
      </form>
      
    </div>`
  if (scopedCode) document.querySelector('#login-company-name').textContent = publicCompanyName || scopedCode
  document.querySelector('#login-message').textContent = message
  if (scopedCode) document.querySelector('.password-entry a').href = './password.html?mode=reset&company=' + encodeURIComponent(scopedCode)
  document.querySelector('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const button = document.querySelector('#login-button')
    const feedback = document.querySelector('#login-message')
    button.disabled = true
    feedback.textContent = ''
    try {
      const company_code = scopedCode || document.querySelector('#login-company').value.trim().toUpperCase()
      const emp_no = document.querySelector('#login-id').value.trim().toUpperCase()
      const password = document.querySelector('#login-password').value
      const response = await fetch(`${SUPABASE_URL}/functions/v1/employee-login`, {
        method: 'POST', headers: {'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY},
        body: JSON.stringify({company_code, emp_no, password})
      })
      if (!response.ok) {
        feedback.textContent = response.status === 429 ? '잠시 후 다시 시도하십시오.' : response.status === 503 ? '로그인 서비스 준비 중입니다.' : '회사코드, 사번 또는 비밀번호를 확인하십시오.'
        return
      }
      const data = await response.json()
      if (!data.access_token || !data.refresh_token || !data.company_id) throw new Error('Invalid login response')
      const { error } = await client.auth.setSession({access_token: data.access_token, refresh_token: data.refresh_token})
      if (error) throw error
      sessionStorage.setItem('next_erp_login_company', String(data.company_id))
      sessionStorage.setItem(companyLoginKey, company_code)
      await loadPortal()
    } catch (error) {
      feedback.textContent = '로그인 또는 메뉴 조회에 실패했습니다. 계정과 권한을 확인하십시오.'
      console.error('Portal sign-in failed')
    } finally {
      button.disabled = false
    }
  })
}

function renderMenus(rows) {
  root.replaceChildren()
  const grouped = new Map()
  for (const row of rows) {
    if (!row.web_group || frameMap.has(row.menu_code)) continue
    if (!grouped.has(row.web_group)) grouped.set(row.web_group, [])
    grouped.get(row.web_group).push(row)
  }
  const names = [...grouped.keys()].sort((a,b) =>
    Math.min(...grouped.get(a).map(r => r.web_sort_order)) - Math.min(...grouped.get(b).map(r => r.web_sort_order)) || a.localeCompare(b, 'ko'))
  for (const groupName of names) {
    const section = document.createElement('details')
    section.className = 'group'
    section.open = groupName === names[0]
    const heading = document.createElement('summary')
    heading.textContent = groupName
    section.append(heading)
    const list = document.createElement('div')
    list.className = 'items'
    for (const row of grouped.get(groupName).sort((a,b) => (a.web_sort_order ?? 999) - (b.web_sort_order ?? 999) || a.menu_id - b.menu_id)) {
      const el = document.createElement('button')
      el.type = 'button'
      const enabled = row.web_enabled_yn === 'Y'
      el.className = enabled ? 'item active' : 'item disabled'
      el.disabled = false
      el.setAttribute('aria-label', enabled ? `${row.menu_name} 실행` : `${row.menu_name} 개발예정`)
      const label = document.createElement('span')
      label.className = 'item-label'
      label.textContent = row.menu_name
      const state = document.createElement('span')
      state.className = 'status'
      state.textContent = enabled ? '↗' : '개발예정'
      el.append(label, state)
      el.addEventListener('click', () => {
        if (!authenticated) { showLogin('로그인 세션이 종료되었습니다.'); return }
        if(supportMode && Date.parse(selectedCompany?.expires_at)<=Date.now()){lockSupport('유지보수 허용기간이 만료되었습니다.');return}
        if (!enabled) {
          document.querySelector('#planned-title').textContent = row.menu_name
          document.querySelector('#planned-dialog').showModal()
          return
        }
        // DB URL은 개발자가 등록한 신뢰된 HTTPS 주소만 실행합니다.
        let url
        try { url = new URL(row.web_url) } catch { setStatus('등록된 WEB 주소가 올바르지 않습니다.', true); return }
        if (url.protocol !== 'https:') { setStatus('HTTPS 주소만 실행할 수 있습니다.', true); return }
        if (!supportMode && matchMedia('(max-width: 700px)').matches) { location.assign(url.href); return }
        const tabName = (supportMode ? 'next_erp_support_' : 'next_erp_') + selectedCompany.company_id + '_' + String(row.menu_code).replace(/[^a-zA-Z0-9_]/g, '_')
        const tab = window.open(url.href, tabName)
        if (tab) { openedTabs.set(tabName, tab); tab.focus() }
        else setStatus('팝업이 차단되었습니다. 브라우저의 새 탭 허용 설정을 확인하십시오.', true)
      })
      list.append(el)
    }
    section.append(list)
    root.append(section)
  }
  setDashboards(rows);
  setStatus(rows.length ? '' : '접근 가능한 WEB 업무 메뉴가 없습니다.')
}

async function loadPortal() {
  const generation = supportGeneration
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError || !user) { showLogin(); return }
  const { data: companies, error } = await client.rpc(supportMode ? 'rpc_support_company_list' : 'rpc_my_company_list')
  if (error) throw error
  if(supportMode && generation!==supportGeneration)return
  let allowedCompany
  if (supportMode) {
    allowedCompany = supportRow(companies)
    if (!allowedCompany) { lockSupport('유효한 유지보수 접근권한이 없습니다. 시스템관리에서 확인하십시오.'); return }
  } else {
    const loginCompany = sessionStorage.getItem('next_erp_login_company')
    if (!loginCompany || (scopedCode && sessionStorage.getItem(companyLoginKey) !== scopedCode)) { showLogin(); return }
    allowedCompany = companies?.find(c => String(c.company_id) === loginCompany)
    if (!allowedCompany) { sessionStorage.removeItem('next_erp_login_company'); sessionStorage.removeItem(companyLoginKey); showLogin('접근 가능한 회사가 없습니다.'); return }
  }
  const scopedCompanies = [allowedCompany]
  authenticated = true
  portalUserId = user.id
  document.body.classList.add('portal-ready');setSidebar(matchMedia('(max-width:700px)').matches);
  authPanel.hidden = true
  document.querySelector('#portal-content').hidden = false
  logoutButton.hidden = false
  logoutButton.textContent = supportMode ? '유지보수 종료' : '로그아웃'
  passwordChangeButton.hidden = supportMode
  const picker = document.querySelector('#company-select')
  picker.replaceChildren()
  for (const company of scopedCompanies) {
    const option = document.createElement('option')
    option.value = String(company.company_id)
    option.textContent = company.company_name
    picker.append(option)
  }
  picker.hidden = true
  async function selectCompany() {
    const company = scopedCompanies.find(c => String(c.company_id) === picker.value)
    if(selectedCompany !== company){++supportCountGeneration;hideSupportApprovalButton();closeSupportApproval(false);closeAccountPopup(false)}
    selectedCompany = company
    operationGuideButton.hidden=false
    displaySupportBanner(company)
    void refreshSupportCount()
    clearDashboards();
    root.replaceChildren()
    userLabel.textContent = '사원정보 확인 중'
    document.title = company.company_name
    document.querySelector('#portal-company-name').textContent = company.company_name
    // 인증 사용자와 선택 회사에 연결된 사원만 표시합니다.
    if (supportMode) userLabel.textContent = `유지보수 · ${company.user_role==='SUPPORT_WRITE'?'업무 수정':'조회 전용'} · 만료 ${new Date(company.expires_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})}`
    else {
    const profileTask = client.from('md_employee')
      .select('emp_no,emp_name').eq('company_id', company.company_id)
      .eq('auth_user_id', user.id).eq('active_yn', 'Y').maybeSingle()
    void Promise.resolve(profileTask).then(({data: employee, error: profileError}) => {
      if (selectedCompany !== company || !authenticated) return
      userLabel.textContent = !profileError && employee?.emp_no && employee?.emp_name
        ? `${employee.emp_no}-${employee.emp_name}` : '사원정보 미연결'
      if (profileError) console.error('Portal employee lookup:', profileError)
    }).catch(error => {
      if (selectedCompany === company && authenticated) userLabel.textContent = '사원정보 조회 실패'
      console.error('Portal employee lookup:', error)
    })
    }
    const { data, error } = await client.rpc('rpc_next_portal_module_list', {p_company_id: company.company_id})
    if (selectedCompany !== company || !authenticated) return
    if (error) { setStatus('회사별 메뉴 조회 실패', true); return }
    renderMenus(buildMenuRows(data || [], company.company_id, supportMode, supportRequest))
  }
  picker.onchange = () => { void selectCompany() }
  await selectCompany()
  if (supportMode && authenticated) { clearInterval(supportTimer); supportTimer=setInterval(()=>{void checkSupport()},10000); void checkSupport() }
}

const supportApprovalDialog = document.querySelector('#support-approval-dialog')
const supportApprovalHost = document.querySelector('#support-approval-host')
const supportApprovalTemplate = document.querySelector('#support-approval-template')
let approvalController = null
function closeSupportApproval(refresh = true) {
  if (approvalController) { approvalController.dispose(); approvalController = null }
  if (supportApprovalDialog.open) supportApprovalDialog.close()
  supportApprovalHost.replaceChildren()
  if(refresh && authenticated) { void refreshSupportCount(); if(!supportApprovalButton.hidden)supportApprovalButton.focus() }
}
supportApprovalDialog.addEventListener('cancel', e => {
  e.preventDefault()
  if(!approvalController?.isBusy())closeSupportApproval()
})
supportApprovalDialog.addEventListener('close', () => { if(!supportApprovalDialog.open && approvalController)closeSupportApproval() })
supportApprovalButton.addEventListener('click', () => {
  if (!authenticated || supportMode || selectedCompany?.user_role !== 'ADMIN' || supportApprovalButton.hidden || !portalUserId) return
  if (supportApprovalDialog.open) return
  const company = selectedCompany
  supportApprovalHost.replaceChildren(supportApprovalTemplate.content.cloneNode(true))
  supportApprovalDialog.showModal()
  approvalController = mountSupportApproval({root:supportApprovalHost.firstElementChild,client,code:company.company_code,expectedCompanyId:company.company_id,expectedUserId:portalUserId,onClose:()=>closeSupportApproval(),onAuthLost:()=>closeSupportApproval(false)})
})

const accountDialog = document.querySelector('#account-popup-dialog')
const accountHost = document.querySelector('#account-popup-host')
let accountController = null
function closeAccountPopup(focus = true) {
  if(accountController){accountController.dispose();accountController=null}
  if(accountDialog.open)accountDialog.close()
  accountHost.replaceChildren()
  if(focus&&authenticated&&!passwordChangeButton.hidden)passwordChangeButton.focus()
}
accountDialog.addEventListener('cancel',e=>{e.preventDefault();if(!accountController?.isBusy())closeAccountPopup()})
accountDialog.addEventListener('close',()=>{if(!accountDialog.open&&accountController)closeAccountPopup()})
passwordChangeButton.addEventListener('click', () => {
  if (!authenticated || supportMode || !selectedCompany || !portalUserId || accountDialog.open) return
  accountDialog.showModal()
  accountController=mountAccountPopup({root:accountHost,client,company:selectedCompany,expectedUserId:portalUserId,onClose:()=>closeAccountPopup(),onAuthLost:()=>closeAccountPopup(false),onPasswordChanged:async()=>{
    // A successful password change must return to login, not open another portal.
    closeAccountPopup(false);closeOpenedTabs();sessionStorage.removeItem('next_erp_login_company');sessionStorage.removeItem(companyLoginKey)
    showLogin('비밀번호가 정상적으로 변경되었습니다. 새 비밀번호로 다시 로그인하십시오.')
    try{const {error}=await client.auth.signOut();if(error)console.error('Password sign out:',error)}catch(error){console.error('Password sign out:',error)}
    showLogin('비밀번호가 정상적으로 변경되었습니다. 새 비밀번호로 다시 로그인하십시오.')
  }})
})

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true
  try {
    if(supportMode) {
      const note=window.prompt('유지보수 처리결과를 입력하십시오. 종료 후 접근권한이 회수됩니다.','')
      if(note===null)return
      if(!note.trim()||[...note.trim()].length>4000){setStatus('처리결과를 1~4,000자로 입력하십시오.',true);return}
      const {error}=await client.rpc('rpc_support_request_end',{p_request_id:supportRequest,p_note:note.trim()})
      if(error)throw error
      notifySupportChange()
    } else {
      const {error}=await client.auth.signOut()
      if(error)throw error
    }
    for (const tab of openedTabs.values()) {
      try { if (!tab.closed) tab.close() } catch { /* 브라우저가 차단할 수 있음 */ }
    }
    openedTabs.clear()
    showLogin(supportMode ? '유지보수 접속을 종료했습니다.' : '로그아웃되었습니다.')
  } catch (error) {
    setStatus('로그아웃에 실패했습니다. 다시 시도하십시오.', true)
    console.error('Portal sign-out:', error)
  } finally {
    logoutButton.disabled = false
  }
})

async function initialize() {
  if (SUPABASE_URL.startsWith('REPLACE_') || SUPABASE_PUBLISHABLE_KEY.startsWith('REPLACE_')) {
    setStatus('js/supabase-config.js에 기존 Supabase URL과 공개 키를 설정하십시오.', true)
    return
  }
  client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, ...(supportMode ? {storageKey:'next-erp-system-admin'} : {}) }
  })
  // 다른 탭에서 로그아웃한 경우 포털을 잠급니다.
  client.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') { if(supportMode)lockSupport('시스템관리자 로그인 세션이 종료되었습니다.'); else {sessionStorage.removeItem('next_erp_login_company'); sessionStorage.removeItem(companyLoginKey); showLogin('로그인 세션이 종료되었습니다.')} }
  })
  try { await lookupCompanyName(); await loadPortal() }
  catch (error) {
    console.error('Portal initialization:', error)
    showLogin('메뉴 조회에 실패했습니다. 관리자에게 문의하십시오.')
  }
}
initialize()
