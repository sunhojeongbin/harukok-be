# 테스트 로그인 도구 정비 (Swagger 기본값 수정 + Postman 컬렉션) — 설계

- 날짜: 2026-12-02
- 규모: 작은 변경 (PR 1개, 브랜치 `chore/dev-test-login-tooling`)

## 의도

소셜 로그인만 있어서 로컬에서 API 를 호출하려면 테스트 로그인(`DEV_TEST_LOGIN=true` + `dev-test-token`)을 써야 한다. 그런데 Swagger 에서 **기본값 그대로 실행하면 401 `SOCIAL_TOKEN_INVALID`** 가 난다. 프론트엔드 팀원과 내가 로컬에서 Swagger · Postman 으로 **기본값 그대로 로그인하고, 토큰을 손으로 옮기지 않고** API 를 부를 수 있게 한다.

## 원인

`SocialLoginRequestDto.provider` 는 공유 enum 스키마(`SOCIAL_PROVIDER_SCHEMA`)를 `$ref` 로 참조하고 예시가 없다. Swagger UI 는 enum 첫 값 `KAKAO` 로 본문을 채우는데, 테스트 토큰은 GOOGLE 전용이라 거부된다. (`$ref` 옆에 속성 예시를 붙여도 OpenAPI 3.0 에서는 무시되므로, 요청 본문 수준 예시로 고친다.)

## 목표

1. Swagger `POST /auth/social/login` 의 기본 요청 본문이 `{ provider: "GOOGLE", idToken: "dev-test-token", deviceId: "swagger" }` — 그대로 Execute 하면 로그인된다
2. Swagger 에서 Authorize 한 토큰이 새로고침 후에도 유지된다 (`persistAuthorization`)
3. Postman 컬렉션 + 로컬 환경 파일: 가져오기만 하면 로그인 → 토큰 자동 저장 → 모든 Bearer API 호출, 재발급 요청도 새 토큰을 자동 저장

## 비목표 · 안티 목표

- 새 API(개발용 토큰 발급 엔드포인트) 추가 안 함
- 운영(배포 서버)에서 테스트 로그인 허용 안 함 — 기존 env 검증(운영에서 `DEV_TEST_LOGIN=true` 면 부팅 실패) 그대로
- 테스트 계정 다중화는 이번에 안 함
- 안티 목표: Postman 파일에 실제 토큰·시크릿이 들어가는 것. 환경 파일의 토큰 값은 비워서 커밋한다

## 접근 방법 (검토한 것)

| 안 | 내용 | 판단 |
| --- | --- | --- |
| A | Swagger 만 수정 (본문 예시 + persistAuthorization) | 원인은 고치지만 Postman 흐름이 없다 |
| **B (선택)** | A + Postman 컬렉션 · 환경 파일 | 새 API · 보안 부담 없이 Swagger · Postman 둘 다 해결 |
| C | 개발 전용 `POST /auth/dev/token` 추가 | 명세에 없는 API, 운영 차단 장치 추가 필요. A 로 이미 해결되는 문제 |

## 설계

### Swagger
- `POST /auth/social/login` 에 `@ApiBody` 이름 있는 예시. 첫 번째(기본 선택) = "테스트 계정 로그인 (DEV_TEST_LOGIN=true)" — 값은 `DEV_TEST_PROVIDER` · `DEV_TEST_ID_TOKEN` 상수에서 가져온다 (하드코딩 중복 금지). 그 밖에 카카오 · 애플 실제 토큰 형태 예시를 둔다
- `setupSwagger` 에 `swaggerOptions: { persistAuthorization: true }`
- `test/swagger.e2e-spec.ts` 에 검사 추가: 로그인 요청 본문의 기본 예시가 GOOGLE + 테스트 토큰. **수정 전에 실패를 먼저 확인한다**

### Postman (`docs/postman/`)
- `harukok.postman_collection.json` — auth(로그인 · 재발급 · 로그아웃), users(내 정보 · 탈퇴), todos(6개 + stats). 컬렉션 수준 Bearer `{{accessToken}}`
- 로그인 · 재발급 요청의 테스트 스크립트가 응답의 `accessToken` · `refreshToken` 을 환경 변수에 저장. 할 일 등록 응답의 `id` 는 `todoId` 에 저장
- `harukok.local.postman_environment.json` — `baseUrl=http://localhost:3000`, `deviceId=postman`, 토큰 값은 빈 문자열
- 단위 테스트(`test/tooling/` 아래)로 컬렉션의 로그인 본문이 `DEV_TEST_PROVIDER` · `DEV_TEST_ID_TOKEN` 과 같은지 대조 (`db-seed.spec.ts` 와 같은 방식)

### 문서
- `docs/guides/swagger-social-login.md`: 기본값으로 로그인된다는 점 반영, 401 일 때 확인할 것(`DEV_TEST_LOGIN` 경고 로그) 추가, Postman 절 추가 (가져오기 → 로그인 → 사용)
- `test-account.md`: 계정 값을 바꿀 때 대조 대상에 Postman 컬렉션 추가

## 빌더에게 맡기는 것

- Postman 요청 이름 · 폴더 구성, 예시 날짜 값
- 컬렉션 대조 테스트를 `test/tooling/` 의 기존 spec 에 넣을지 새 파일로 둘지
