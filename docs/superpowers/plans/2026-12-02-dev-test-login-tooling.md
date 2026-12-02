# 테스트 로그인 도구 정비 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Swagger 에서 기본값 그대로 테스트 계정 로그인이 되게 고치고, 토큰을 자동 저장하는 Postman 컬렉션을 추가한다.

**Architecture:** `POST /auth/social/login` 에 `@ApiBody` 이름 있는 예시(첫 번째 = 테스트 로그인, 값은 `dev-test-login.ts` 상수)를 붙이고 Swagger UI 에 `persistAuthorization` 을 켠다. Postman 컬렉션 · 환경 JSON 은 `docs/postman/` 에 두고, `test/tooling/` 단위 테스트가 내용을 앱 상수 · 엔드포인트 목록과 대조한다.

**Tech Stack:** NestJS 11, `@nestjs/swagger` 11.4, Jest(ts-jest), supertest, Postman Collection v2.1

**Spec:** `docs/superpowers/specs/2026-12-02-dev-test-login-tooling-design.md`

## Global Constraints

- 브랜치 `chore/dev-test-login-tooling` (이미 생성, 설계 문서 커밋됨). 커밋은 Conventional Commits, 한국어, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- 테스트 계정 값은 `src/modules/auth/social/dev-test-login.ts` 의 `DEV_TEST_PROVIDER`(`'GOOGLE'`) · `DEV_TEST_ID_TOKEN`(`'dev-test-token'`) 에서 가져온다. 코드에 문자열 중복 금지 (Postman JSON 은 상수를 못 쓰므로 테스트로 대조)
- 새 API 추가 금지. 운영 차단(env 검증) 변경 금지
- 테스트 · 커밋 파일에는 가짜 값만. Postman 환경 파일의 토큰 값은 `""`
- 테스트 먼저 작성 → 실패 확인 → 구현 (CLAUDE.md 5장). 테스트 삭제 · skip · 단언 약화 금지
- DTO · 컨트롤러 Swagger 수정은 `swagger-dto` 스킬(`docs/guides/swagger-dto.md`) 규칙을 따른다
- 완료 기준: `npm run verify` 통과 + PR 생성. 병합은 사람이 한다

## Review Focus

1. **환경 파일에 실제 토큰이 남은 채 커밋됨** — Postman 에서 쓰다 보면 값이 채워진 파일을 내보내기 쉽다. 커밋본의 `accessToken` · `refreshToken` · `todoId` 값은 빈 문자열이어야 한다 → Task 2 테스트
2. **재발급 후 새 refreshToken 을 저장하지 않음** — 재발급은 이전 토큰을 폐기하므로, 저장을 빠뜨리면 두 번째 재발급이 401 `REFRESH_TOKEN_REVOKED` 가 되고 세션까지 끊긴다. 재발급 스크립트가 두 토큰을 모두 저장해야 한다 → Task 2 테스트
3. **로그인 · 재발급 · 로그아웃의 deviceId 불일치** — 다르면 401 `REFRESH_TOKEN_INVALID`. 세 요청 모두 `{{deviceId}}` 를 써야 한다 → Task 2 테스트
4. **애플 예시를 고르면 400** — `authorizationCode` 는 애플 필수. 애플 예시에 들어 있어야 한다 → Task 1 테스트
5. **컬렉션이 API 와 어긋남** — 경로 오타나 빠진 API 는 팀원이 늦게 발견한다. 컬렉션의 `METHOD 경로` 집합이 현재 14개 엔드포인트와 같아야 한다 → Task 2 테스트

---

### Task 1: Swagger 로그인 기본 예시 · 인증 유지

**Files:**
- Modify: `src/modules/auth/dto/swagger-docs.ts` (예시 객체 추가)
- Modify: `src/modules/auth/controller/auth.controller.ts:39-58` (`@ApiBody` 추가)
- Modify: `src/common/swagger/setup-swagger.ts:19-20` (`swaggerOptions`)
- Test: `test/swagger.e2e-spec.ts`

**Interfaces:**
- Produces: `SOCIAL_LOGIN_EXAMPLES` (`swagger-docs.ts`) — `Record<string, { summary: string; value: Record<string, string> }>`, 키 순서 `devTestLogin`, `kakao`, `apple`. `devTestLogin.value` = `{ provider: DEV_TEST_PROVIDER, idToken: DEV_TEST_ID_TOKEN, deviceId: EXAMPLE.deviceId }`

- [ ] **Step 1: 실패하는 테스트 작성** — `OpenApiDoc` 의 operation 타입에 `requestBody?: { content: Record<string, { examples?: Record<string, { summary?: string; value: Record<string, unknown> }> }> }` 추가 후, `describe('GET /docs-json')` 안에:

```ts
it('로그인 요청 본문의 첫 예시는 테스트 계정 로그인이다 (기본값 그대로 Execute 하면 로그인된다)', () => {
  const examples =
    doc.paths['/auth/social/login']?.post.requestBody?.content['application/json']?.examples ?? {};
  const [first] = Object.values(examples);
  expect(first?.value).toEqual({ provider: DEV_TEST_PROVIDER, idToken: DEV_TEST_ID_TOKEN, deviceId: 'swagger' });
});

it('로그인 애플 예시에는 필수인 authorizationCode 가 있다', () => {
  const examples =
    doc.paths['/auth/social/login']?.post.requestBody?.content['application/json']?.examples ?? {};
  const apple = Object.values(examples).find((e) => e.value.provider === 'APPLE');
  expect(apple?.value.authorizationCode).toEqual(expect.any(String));
});
```

  그리고 `describe('GET /docs-json')` 밖에:

```ts
it('Swagger UI 는 Authorize 한 토큰을 새로고침 후에도 유지한다', async () => {
  const res = await request(app.getHttpServer()).get('/docs/swagger-ui-init.js');
  expect(res.status).toBe(200);
  expect(res.text).toMatch(/"persistAuthorization":\s*true/);
});
```

- [ ] **Step 2: 실패 확인** — `npm run test:e2e -- swagger` → 새 3개 FAIL (examples 없음 · persistAuthorization 없음). 기존 테스트는 PASS
- [ ] **Step 3: 구현** — `SOCIAL_LOGIN_EXAMPLES` 정의(summary: 테스트 로그인은 `'테스트 계정 로그인 (DEV_TEST_LOGIN=true 일 때만)'`, kakao 는 `provider: 'KAKAO'` + 가짜 id_token 문자열, apple 은 `provider: 'APPLE'` + `authorizationCode: EXAMPLE.authorizationCode` + `name: EXAMPLE.name`, 모두 `deviceId: EXAMPLE.deviceId`). 컨트롤러 `login` 에 `@ApiBody({ type: SocialLoginRequestDto, examples: SOCIAL_LOGIN_EXAMPLES })`. `SwaggerModule.setup(SWAGGER_PATH, app, document, { swaggerOptions: { persistAuthorization: true } })`
- [ ] **Step 4: 통과 확인** — `npm run test:e2e -- swagger` → 전부 PASS. 수동: `npm run start:dev` 후 `/docs` 에서 로그인 Try it out 기본 본문이 GOOGLE + `dev-test-token` 인지 확인 (로컬 `.env` 에 `DEV_TEST_LOGIN=true` 필요 — `.env` 는 읽지 말고 사람에게 확인 요청)
- [ ] **Step 5: 커밋** — `fix: Swagger 로그인 기본 예시를 테스트 계정으로 — provider 기본값 KAKAO 로 401 나던 문제` (+ persistAuthorization 은 본문에 한 줄)

### Task 2: Postman 컬렉션 · 로컬 환경

**Files:**
- Create: `docs/postman/harukok.postman_collection.json`
- Create: `docs/postman/harukok.local.postman_environment.json`
- Test: `test/tooling/postman.spec.ts`

**Interfaces:**
- Consumes: `DEV_TEST_PROVIDER`, `DEV_TEST_ID_TOKEN` (`src/modules/auth/social/dev-test-login.ts`)
- Produces: 환경 변수 이름 `baseUrl`(`http://localhost:3000`), `deviceId`(`postman`), `accessToken`, `refreshToken`, `todoId` — Task 3 문서가 이 이름을 쓴다

- [ ] **Step 1: 실패하는 테스트 작성** — `test/tooling/postman.spec.ts`. `fs` 로 두 JSON 을 읽고, 컬렉션 item 을 재귀로 펼쳐 `{ name, method, path, body, testScript }` 목록을 만드는 헬퍼(경로는 `{{baseUrl}}` 을 뗀 `url.raw` 에서 쿼리 제거, `{{todoId}}` → `:todoId`). 케이스:
  - `'엔드포인트 14개를 빠짐없이 담는다'` — `METHOD path` 집합이 정확히 `GET /health`, `GET /terms`, `POST /auth/social/login`, `POST /auth/token/refresh`, `POST /auth/logout`, `GET /users/me`, `DELETE /users/me`, `GET /todos/stats`, `GET /todos`, `POST /todos`, `PATCH /todos/:todoId`, `PATCH /todos/:todoId/completion`, `DELETE /todos/:todoId`, `POST /todos/:todoId/restore`
  - `'로그인 본문은 앱의 테스트 로그인 값과 같다'` — 로그인 body JSON 의 `provider` = `DEV_TEST_PROVIDER`, `idToken` = `DEV_TEST_ID_TOKEN`
  - `'로그인 · 재발급 · 로그아웃은 같은 {{deviceId}} 를 쓴다'`
  - `'로그인 · 재발급은 accessToken · refreshToken 을 모두 환경 변수에 저장한다'` — 각 testScript 에 `pm.environment.set('accessToken'` 와 `pm.environment.set('refreshToken'` 포함
  - `'할 일 등록은 응답 id 를 todoId 에 저장한다'`
  - `'컬렉션 인증은 Bearer {{accessToken}} 이다'` — `collection.auth.type === 'bearer'`, token 값 `{{accessToken}}`
  - `'커밋된 환경 파일의 토큰 · todoId 는 비어 있다'` — `accessToken` · `refreshToken` · `todoId` 값 `''`, `baseUrl` = `http://localhost:3000`
- [ ] **Step 2: 실패 확인** — `npx jest test/tooling/postman.spec.ts` → FAIL (파일 없음)
- [ ] **Step 3: 컬렉션 · 환경 작성** — Collection v2.1 스키마. 폴더 `health`·`terms`·`auth`·`users`·`todos`. 로그인 · 재발급 본문은 `"deviceId": "{{deviceId}}"`, 재발급 · 로그아웃 본문의 `refreshToken` 은 `{{refreshToken}}`. 할 일 요청의 날짜 예시는 `2026-12-02`, stats 는 `startDate=2026-11-30&endDate=2026-12-31` 범위(42일 이내). 로그아웃 · 탈퇴 요청 description 에 "토큰 · 계정이 폐기된다" 경고
- [ ] **Step 4: 통과 확인** — `npx jest test/tooling/postman.spec.ts` → PASS
- [ ] **Step 5: 커밋** — `feat: 로컬 테스트용 Postman 컬렉션 · 환경 — 로그인 토큰 자동 저장`

### Task 3: 가이드 문서 · 검증 · PR

**Files:**
- Modify: `docs/guides/swagger-social-login.md` (2장: 기본 예시 그대로 실행, 예시 목록 설명, 401 이면 `DEV_TEST_LOGIN` 경고 로그 확인 / 새 절 "Postman 으로 테스트": 가져오기 → 환경 `harukok local` 선택 → 로그인 → 다른 요청, 1시간 뒤 재발급)
- Modify: `docs/guides/test-account.md` ("값을 바꿀 때" 에 `docs/postman/harukok.postman_collection.json` 과 `test/tooling/postman.spec.ts` 추가)

- [ ] **Step 1: 문서 수정** — 위 내용. 환경 변수 이름은 Task 2 Interfaces 그대로
- [ ] **Step 2: 전체 검증** — `npm run verify` → 모두 통과 (실패 시 출력 그대로 보고)
- [ ] **Step 3: 커밋** — `docs: 테스트 로그인 가이드에 Swagger 기본 예시 · Postman 사용법 추가`
- [ ] **Step 4: push · PR** — `git push -u origin chore/dev-test-login-tooling`, `gh pr create`. 본문: 원인(provider 기본값 KAKAO), 변경 체크리스트(설계 문서 목표 1~3), 수동 확인 결과, 끝에 `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
