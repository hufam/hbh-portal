import { returnToCompanyPortal } from './portal-return.js?v=20261213-29'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js'
const $ = id => document.getElementById(id)
const params = new URLSearchParams(location.search)
const emailMode = params.get('mode') === 'email'
const code = (params.get('company') || '').trim().toUpperCase()
const portalUrl = new URL('./index.html', location.href)
if (/^[A-Z0-9]{1,64}$/.test(code)) portalUrl.searchParams.set('company', code)
const accountUrl = new URL('./account.html', location.href)
if (/^[A-Z0-9]{1,64}$/.test(code)) accountUrl.searchParams.set('company', code)
const emailUrl = new URL(accountUrl.href); emailUrl.searchParams.set('mode', 'email')
if (emailMode) {
 document.title = 'HBH ERP | 이메일 변경'
 document.querySelector('.top h1').textContent = '이메일 변경'
 $('account-heading').textContent = '이메일 변경'
 $('account-return').textContent = '내 계정관리로 돌아가기'
}
$('account-return').href = emailMode ? accountUrl.href : portalUrl.href
const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}})
let profile = null, busy = false, requestedEmail = null, signedOut = false
function say(text, error=false){ const el=$('account-message'); el.textContent=text; el.classList.toggle('error',error) }
function setBusy(value){busy=value; for(const id of ['email-open','email-send','email-cancel','account-refresh','email-back']) $(id).disabled=value }
function resetForm(){ $('email-form').reset(); $('email-form').hidden=true }
function deny(text){profile=null;resetForm();$('account-body').hidden=true;$('account-loading').hidden=false;$('account-loading').textContent=text;setBusy(false)}
async function readProfile(c=client){
 const {data:{user},error}=await c.auth.getUser()
 if(error || !user?.id || !user.email || !user.email_confirmed_at) throw new Error('AUTH')
 const {data:companies,error:ce}=await c.rpc('rpc_my_company_list')
 if(ce) throw new Error('COMPANY')
 const company=(companies||[]).find(x=>x.company_code===code && ['ADMIN','USER','VIEWER'].includes(x.user_role))
 if(!company) throw new Error('COMPANY')
 const {data:employee,error:ee}=await c.from('md_employee').select('emp_no,emp_name,email').eq('company_id',company.company_id).eq('auth_user_id',user.id).maybeSingle()
 if(ee || !employee) throw new Error('EMPLOYEE')
 return {user,company,employee}
}
function display(p){
 if(signedOut) return
 profile=p
 $('account-company').textContent=p.company.company_code+' / '+p.company.company_name
 $('account-emp-no').textContent=p.employee.emp_no
 $('account-emp-name').textContent=p.employee.emp_name
 $('account-role').textContent=p.company.user_role
 $('account-email').textContent=p.user.email
 const pending=typeof p.user.new_email==='string'?p.user.new_email.trim():''
 $('account-pending').hidden=!pending
 $('account-pending').textContent=pending?'인증 대기 중: '+pending:''
 const url=new URL('./password.html?mode=change',location.href);url.searchParams.set('company',p.company.company_code);$('account-password').href=url.href
 $('account-loading').hidden=true;$('account-body').hidden=false
 $('account-overview').hidden=emailMode
 $('email-change-view').hidden=!emailMode
 $('email-current-value').textContent=p.user.email
 if(emailMode){$('email-form').hidden=false;$('email-back-actions').hidden=true}
 if(String(p.employee.email||'').toLowerCase().trim()!==p.user.email.toLowerCase().trim()){
   $('email-open').disabled=true
   if(emailMode){resetForm();$('email-back-actions').hidden=false}
   say('인증 이메일과 사원 이메일이 일치하지 않습니다. 관리자에게 정합성 확인을 요청하십시오.',true)
 } else if(requestedEmail && p.user.email.toLowerCase()===requestedEmail){
   requestedEmail=null;say('이메일 변경 및 현재 회사 사원정보 반영이 완료되었습니다.')
 }
}
async function load(){
 if(busy||signedOut)return;setBusy(true);say('');resetForm()
 try{const p=await readProfile();if(!signedOut)display(p)}
 catch{deny('유효한 회사 로그인 및 사원 연결이 필요합니다. 포털에서 다시 로그인하십시오.')}
 finally{setBusy(false);if(profile && String(profile.employee.email||'').trim().toLowerCase()!==profile.user.email.trim().toLowerCase())$('email-open').disabled=true}
}
$('email-open').addEventListener('click',()=>{if(!profile||busy||signedOut||emailMode)return; location.assign(emailUrl.href)})
function backToAccount(){if(!busy)location.replace(accountUrl.href)}
$('email-cancel').addEventListener('click',()=>{resetForm();backToAccount()})
$('email-back').addEventListener('click',backToAccount)
$('account-refresh').addEventListener('click',load)
function returnAccountPortal(){if(!busy)returnToCompanyPortal(portalUrl,text=>say(text))}
$('account-close').addEventListener('click',returnAccountPortal)
$('account-return').addEventListener('click',e=>{e.preventDefault();if(emailMode)backToAccount();else returnAccountPortal()})
$('email-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!emailMode||!profile||busy||signedOut||$('email-form').hidden)return
 const shown=profile, email=$('account-new-email').value.trim().toLowerCase(), password=$('account-current-password').value
 if(!password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||email===shown.user.email.trim().toLowerCase()){say('현재와 다른 유효한 이메일 및 현재 비밀번호를 입력하십시오.',true);return}
 if(!window.confirm('이메일 변경 인증을 요청하시겠습니까? 연결된 모든 회사에 적용됩니다.'))return
 setBusy(true);say('');let reauth
 try{
   const fresh=await readProfile();if(signedOut||fresh.user.id!==shown.user.id||fresh.user.email!==shown.user.email)throw new Error('SESSION')
   // Isolated, non-persisted reauthentication: no change to shared portal session.
   reauth=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'hbh-account-reauth'}})
   const {data,error}=await reauth.auth.signInWithPassword({email:fresh.user.email,password})
   if(error||data.user?.id!==fresh.user.id){say('현재 비밀번호 또는 인증 상태를 확인하십시오.',true);return}
   const {error:check}=await reauth.rpc('rpc_my_account_email_check',{p_email:email})
   if(check){say('신규 이메일을 사용할 수 없거나 계정 상태가 유효하지 않습니다. 관리자에게 확인하십시오.',true);return}
   const current=await client.auth.getUser();if(signedOut||current.error||current.data.user?.id!==fresh.user.id)throw new Error('SESSION')
   const redirectTo=new URL('./account-email-confirm.html',location.href).href
   const {error:change}=await reauth.auth.updateUser({email},{emailRedirectTo:redirectTo})
   if(change){say('인증 메일 요청에 실패했습니다. 이메일 주소 및 인증 설정을 확인하거나 잠시 후 다시 시도하십시오.',true);return}
   requestedEmail=email;resetForm();$('email-back-actions').hidden=false
   say('이메일 변경 요청이 접수되었습니다. 기존 및 신규 이메일에서 인증을 완료한 뒤 내 계정관리에서 계정정보를 새로고침하십시오.')
 }catch{say('계정 상태 확인에 실패했습니다. 포털에서 다시 로그인한 뒤 시도하십시오.',true)}
 finally{$('account-current-password').value='';if(reauth){try{await reauth.auth.signOut({scope:'local'})}catch{ /* non-persisted session */ }}setBusy(false)}
})
client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){signedOut=true;deny('로그인 세션이 종료되었습니다. 포털에서 다시 로그인하십시오.')}})
void load()
