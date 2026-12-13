# HBH ERP WEB ERP PORTAL V1
HR COMP 원본 포털 기반 독립 정적 사이트. CSS 원본 유지.

- 저장소 hbh-portal, Pages main / root. ZIP 내부 파일을 루트에 업로드.
- HBH ERP 이메일 인증, rpc_my_company_list, rpc_next_company_module_list 사용.
- 모듈별 hbh-{id}-pages 배포 필요. 아직 배포되지 않은 모듈은 열리지 않습니다.
- 동일 GitHub Pages origin에서 모듈과 인증 세션 공유. 각 모듈 진입부에서 회사 및 모듈 권한 재검증 필요.
- 비밀번호 재설정 사용 전 Supabase Auth Redirect URLs에 실제 포털 password.html 주소 등록.
- 실제 로그인, 권한, 모듈 연결은 배포 후 검증 필요.

- 19개 업무 모듈의 HBH Pages 배포 및 진입 확인 후 이 버전의 포털을 배포합니다.
- 기존 회사별 권한 및 인증 저장 키는 유지합니다.

## 내 계정관리 V1 (2026-12-13)
- 포털의 비밀번호 변경 버튼을 내 계정관리로 변경. 기존 password.html 및 password.js의 변경/복구 동작 유지.
- DB 16_my_account_email.sql 적용 및 17_my_account_email_verify.sql 검증 후 배포.
- Supabase Auth Email provider의 Confirm email 및 Secure email change ON 확인. URL Configuration > Redirect URLs에 `https://hufam.github.io/hbh-portal/account-email-confirm.html` 추가 (기존 password.html 주소 유지).
- 이메일 변경 요청은 현재 비밀번호 재확인 후 Supabase updateUser 사용. 양쪽 인증 완료 후 DB 트리거가 기존 AUTH UUID에 연결된 전체 사원의 이메일을 동기화.
- 인증 완료 확인은 원래 내 계정관리에서 새로고침. 실제 메일 발송/두 주소 확인/로그인 검증 필요.
