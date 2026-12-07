# 게스트 모드 할 일 동기화 (`POST /todos/sync`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 게스트가 기기에 쌓은 할 일을 로그인 직후 한 번에 계정으로 올리는 `POST /todos/sync` 를 추가한다. 재전송해도 중복이 생기지 않아야 한다.

**Architecture:** 기존 `todos` 모듈에 UseCase 1개, 저장소 메서드 1개, 컨트롤러 핸들러 1개를 더한다. 저장은 `INSERT … SELECT FROM unnest(...) ON CONFLICT (id) DO NOTHING RETURNING id` 한 문장이고, 앱이 만든 UUID v7 을 `todos.id` 로 쓴다. 마이그레이션은 없다.

**Tech Stack:** NestJS 11, class-validator 0.15 (`IsUUID('7')` 지원 확인됨), class-transformer, TypeORM `DataSource.query`, PostgreSQL 18, Jest + supertest

**Spec:** `docs/superpowers/specs/2026-12-07-guest-todo-sync-design.md` (노션 API 설계서 4장 14번과 같은 내용)

## Global Constraints

- 브랜치 `feat/todo-sync` (이미 있음). 커밋은 Conventional Commits, 한국어, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- 요청 `{ todos: [{ id, title, dueDate, completed }] }`, 1~500건. 응답 **200** `{ syncedCount }`
- `id`: UUID **v7** 만 허용 / `title`: `@StripHtml()` + `@IsString()` + `@TextLength(1, 250)` / `dueDate`: `@IsDateOnly()` / `completed`: `@IsBoolean()` 필수
- `completed: true` 일 때 `completed_at = now()` (서버 시각)
- 같은 `id` 가 이미 있으면 건너뛴다. 기존 행은 절대 바뀌지 않는다. 기존 할 일은 추가만 하고 덮어쓰지 않는다
- 항목 하나라도 무효면 400 `VALIDATION_FAILED`, 0건 저장 / 탈퇴 후 토큰은 404 `USER_NOT_FOUND`
- Swagger 데코레이터는 `swagger-dto` 스킬 규칙을 따른다 (`test/swagger.e2e-spec.ts` 가 검사)
- 테스트 먼저 작성하고 실패를 확인한다. `docs/spec/**` 는 건드리지 않는다
- 완료 기준: `npm run verify` 통과

## Review Focus

1. 한 요청 안에 같은 `id` 가 두 번 들어오는 경우 → 오류 없이 1건만 저장, `syncedCount: 1` (Task 2 e2e)
2. 같은 `id` 에 제목을 바꿔서 재전송하는 경우 → 기존 제목 유지, `syncedCount: 0` (Task 2 e2e)
3. 다른 사용자의 할 일 `id` 를 보내는 경우 → 그 사람의 행은 그대로이고 내 계정에는 들어오지 않는다 (Task 2 e2e)
4. HTML 만 있는 제목(`<b></b>`)처럼 정리 후 비는 항목이 하나 섞인 경우 → 400, 0건 저장 (Task 2 e2e)
5. 최대 크기 요청(250자 한글 제목 × 500건, 약 450KB) → Express 기본 JSON 한도(100KB)에 걸려 413 이 나면 안 된다. `/todos/sync` 경로만 JSON 한도를 1MB 로 올린다 (Task 2, 내 판단. 전역 100KB 는 보안 e2e 가 고정)

---

### Task 1: DTO · UseCase · 저장소 인터페이스

**Files:**
- Modify: `src/modules/todos/dto/todo.dto.ts` (DTO 3개 추가)
- Modify: `src/modules/todos/repositories/todos.store.ts` (`SyncTodoInput` 타입, `TodosStore.sync`, `PgTodosStore.sync`). 인터페이스만 바꾸면 typecheck 가 깨져 종료 훅이 막으므로 Pg 구현도 여기서 넣는다. DB 동작 검증은 Task 2 e2e 가 맡는다
- Modify: `test/fixtures/fake-todos-store.ts` (`sync: jest.fn()` 추가)
- Create: `src/modules/todos/usecases/sync-todos.usecase.ts`
- Test: `src/modules/todos/usecases/sync-todos.usecase.spec.ts`

**Interfaces:**
- Produces:
  - `SyncTodoItemDto { id: string; title: string; dueDate: string; completed: boolean }`
  - `SyncTodosRequestDto { todos: SyncTodoItemDto[] }`: `@IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => SyncTodoItemDto)`. 중첩 항목에도 `@StripHtml` 이 적용되려면 `@Type` 이 필요하다
  - `SyncTodosResponseDto { syncedCount: number }`
  - `type SyncTodoInput = { id: string; title: string; dueDate: string; completed: boolean }` (`todos.store.ts`)
  - `TodosStore.sync(userId: string, todos: SyncTodoInput[]): Promise<number | null>`: 새로 저장한 건수. 사용자가 없으면 `null`
  - `SyncTodosUseCase.execute(userId: string, body: SyncTodosRequestDto): Promise<SyncTodosResponseDto>`

- [ ] **Step 1: 실패하는 테스트 작성** (`sync-todos.usecase.spec.ts`, `create-todo.usecase.spec.ts` 와 같은 구조와 fixture 사용)

```ts
const item = { id: TODO_ID, title: '가짜 할 일', dueDate: '2026-11-17', completed: true };
it('성공: 저장소가 센 건수를 syncedCount 로', ...)            // sync → 3, 결과 { syncedCount: 3 }, toHaveBeenCalledWith(USER, [item])
it('NOT_FOUND 계열: 전부 이미 있으면 0 — 오류 아님', ...)      // sync → 0, 결과 { syncedCount: 0 }
it('NOT_FOUND: 사용자가 없으면 USER_NOT_FOUND', ...)          // sync → null, BusinessException + UsersErrors.USER_NOT_FOUND
it('권한: Bearer 사용자의 할 일로 저장한다', ...)               // execute('fake-bearer-user', ...) → calls[0][0] === 'fake-bearer-user'
it('저장 실패: 그대로 전파한다', ...)                           // sync rejects DB_DOWN → rejects.toBe(DB_DOWN)
```

- [ ] **Step 2: 실패 확인**: `npx jest src/modules/todos/usecases/sync-todos.usecase.spec.ts` 실행. Expected: FAIL (`Cannot find module './sync-todos.usecase'`)

- [ ] **Step 3: 구현**: 위 Interfaces 의 DTO, 타입, 시그니처, UseCase 를 만든다. UseCase 는 `CreateTodoUseCase` 와 같은 모양으로, `null` 이면 `UsersErrors.USER_NOT_FOUND` 를 던진다. `fakeStore` 에 `sync: jest.fn()` 를 추가한다. `PgTodosStore.sync` 는 아래 SQL 을 그대로 쓴다. 배열 4개를 `$2..$5` 로 넘기고 반환 행 수를 센다. FK 위반은 `create` 처럼 `isUserForeignKeyViolation` 로 잡아 `null` 을 돌려준다.

```sql
INSERT INTO todos (id, user_id, title, due_date, completed_at)
SELECT t.id, $1, t.title, t.due_date, CASE WHEN t.completed THEN now() END
FROM unnest($2::uuid[], $3::text[], $4::date[], $5::boolean[]) AS t(id, title, due_date, completed)
ON CONFLICT (id) DO NOTHING
RETURNING id
```

DTO 의 Swagger 설명과 예시는 `swagger-dto` 스킬을 따른다: `id` 는 `format: 'uuid'` 에 v7 예시, `completed` 는 "true 면 서버 시각으로 완료 처리"

- [ ] **Step 4: 통과 확인**: Step 2 와 같은 명령을 실행한다. Expected: 5 passed

- [ ] **Step 5: 커밋**: `git commit -m "feat: 게스트 할 일 동기화 UseCase · DTO 추가"`

---

### Task 2: Pg 저장소 · 컨트롤러 · e2e

**Files:**
- Modify: `src/modules/todos/controller/todos.controller.ts` (`@Post('sync')`)
- Modify: `src/modules/todos/todos.module.ts` (`SyncTodosUseCase` 등록)
- Modify: `src/app.setup.ts` (JSON 본문 한도 1MB)
- Test: `test/todos.e2e-spec.ts` (`describe('POST /todos/sync')` 추가)

**Interfaces:**
- Consumes: Task 1 의 `PgTodosStore.sync`, `SyncTodosUseCase`, DTO 3개

- [ ] **Step 1: 실패하는 e2e 작성**: 기존 `me`, `other`, `http`, `auth`, `row`, `list`, `create` 헬퍼를 쓴다. id 는 v7 형식의 가짜 값을 쓴다 (예: `'01930000-0000-7000-8000-00000000000' + n`)

```ts
describe('POST /todos/sync', () => {
  it('200 { syncedCount }: 목록에 생기고 id 는 보낸 값 그대로, 순서는 id 순', ...)          // 2건 → syncedCount 2, list() 의 id 순서 = 보낸 id 오름차순
  it('completed: true 는 서버 시각으로 완료, false 는 미완료', ...)                         // row(id).completed_at 이 요청 전후 시각 사이 / null
  it('재전송(제목을 바꿔도)은 syncedCount 0, 기존 행 그대로', ...)                          // 두 번째 응답 0, row(id).title 은 처음 값
  it('요청 안 같은 id 두 번 → 1건만, syncedCount 1', ...)
  it('남의 할 일 id 는 건너뛰고 그 행은 바뀌지 않는다', ...)                               // other 로 create → 그 id 로 me 가 sync → 0, row 제목·소유 그대로, list(me) 에 없음
  it('기존 할 일은 그대로 두고 더한다', ...)                                                 // create 1건 후 sync 1건 → list 2건
  it('400 VALIDATION_FAILED, 0건 저장: [] · 501건 · v4 id · 시각 포함 dueDate · completed 누락 · 정리 후 빈 제목이 섞인 요청', ...)
                                                                                             // 각각 400, 이후 SELECT count(*) FROM todos WHERE user_id = me.id 가 0
  it('250자 한글 제목 × 500건(약 450KB)도 받는다', ...)                                       // 200, syncedCount 500
  it('제목의 HTML 은 지운다', ...)                                                          // '<b>장보기</b>' → row.title '장보기'
  it('Bearer 가 없으면 401 ACCESS_TOKEN_INVALID', ...)
  it('탈퇴 후 남은 토큰이면 404 USER_NOT_FOUND', ...)                                        // DELETE FROM users WHERE id = me.id 후 sync
});
```

- [ ] **Step 2: 실패 확인**: `npm run test:e2e -- todos.e2e-spec.ts -t "POST /todos/sync"` 실행. Expected: FAIL (404 Cannot POST /todos/sync)

- [ ] **Step 3: 컨트롤러 · 모듈 · 본문 한도**
  - `@Post('sync') @HttpCode(HttpStatus.OK)`, `@ApiOkResponse({ type: SyncTodosResponseDto })`, `@ApiBadRequestResponse` (VALIDATION_FAILED: 0~500건 · v7 아님 · 항목 하나라도 무효면 전부 거부), `@ApiNotFoundResponse` (USER_NOT_FOUND)
  - `ApiOperation` description: "로그인 직후 게스트 할 일을 일괄 업로드. 같은 id 는 건너뛴다 (재전송 안전)"
  - `TodosModule.providers` 에 `SyncTodosUseCase` 추가
  - `configureApp` 에 `app.use('/todos/sync', <이름 있는 래퍼>(json({ limit: '1mb' })))` 를 넣는다. 전역 `useBodyParser` 는 보안 e2e(100KB → 413)를 깨고, 래퍼 없이 `json()` 을 쓰면 Nest 가 전역 기본 파서를 건너뛴다

- [ ] **Step 4: 통과 확인**: Step 2 와 같은 명령을 실행해 전부 PASS 가 나와야 한다. 이어서 `npm run test:e2e -- swagger.e2e-spec.ts` 도 PASS 여야 한다

- [ ] **Step 5: 전체 검증**: `npm run verify`. Expected: 종료 코드 0

- [ ] **Step 6: 커밋**: `git commit -m "feat: POST /todos/sync 게스트 할 일 동기화 API"`

---

### Task 3: PR

- [ ] **Step 1: 셀프 리뷰**: 설계 문서의 "결정된 동작" 항목을 하나씩 테스트 이름과 대조한다
- [ ] **Step 2: push + PR**: `git push -u origin feat/todo-sync` 후 `gh pr create`. 본문에 다음을 넣는다
  - 명세 체크리스트 (노션 API 설계서 4장 14번 항목별)
  - `app.setup.ts` JSON 한도를 바꾼 이유
  - "`docs/spec/` 사본 갱신은 사람이 별도 PR 로 한다"
  - `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
- [ ] **Step 3: CI(`ci` 잡) 통과를 확인한다.** 병합은 사람이 한다
