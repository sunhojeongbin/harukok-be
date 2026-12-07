import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { setupSwagger } from '../src/common/swagger/setup-swagger';
import {
  DEV_TEST_ID_TOKEN,
  DEV_TEST_PROVIDER,
} from '../src/modules/auth/social/dev-test-login';

interface OpenApiDoc {
  info: { title: string };
  paths: Record<
    string,
    Record<
      string,
      {
        responses: Record<string, unknown>;
        tags?: string[];
        security?: Record<string, string[]>[];
        parameters?: {
          name: string;
          in: string;
          description?: string;
          example?: unknown;
          schema?: { example?: unknown };
        }[];
        requestBody?: {
          content: Record<
            string,
            {
              examples?: Record<
                string,
                { summary?: string; value: Record<string, unknown> }
              >;
            }
          >;
        };
      }
    >
  >;
  components: {
    securitySchemes?: Record<string, { scheme?: string }>;
    schemas?: Record<
      string,
      {
        enum?: string[];
        properties?: Record<
          string,
          {
            description?: string;
            example?: unknown;
            maxLength?: number;
            enum?: string[];
            type?: string;
            $ref?: string;
            allOf?: { $ref?: string }[];
          }
        >;
      }
    >;
  };
}

describe('Swagger /docs (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /docs 는 Swagger UI 를 돌려준다', async () => {
    const res = await request(app.getHttpServer()).get('/docs').redirects(1);

    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('Swagger UI 는 Authorize 한 토큰을 새로고침 후에도 유지한다', async () => {
    const res = await request(app.getHttpServer()).get(
      '/docs/swagger-ui-init.js',
    );

    expect(res.status).toBe(200);
    expect(res.text).toMatch(/"persistAuthorization":\s*true/);
  });

  describe('GET /docs-json', () => {
    let doc: OpenApiDoc;

    beforeAll(async () => {
      const res = await request(app.getHttpServer()).get('/docs-json');
      expect(res.status).toBe(200);
      doc = res.body as OpenApiDoc;
    });

    it('제목이 하루콕 API 다', () => {
      expect(doc.info.title).toBe('하루콕 API');
    });

    it('GET /health 의 200·503 응답과 태그를 담는다', () => {
      const health = doc.paths['/health']?.get;

      expect(health?.tags).toEqual(['health']);
      expect(Object.keys(health?.responses ?? {}).sort()).toEqual([
        '200',
        '503',
      ]);
    });

    it('GET /terms 를 terms 태그와 200·404 응답으로 담는다', () => {
      const terms = doc.paths['/terms']?.get;

      expect(terms?.tags).toEqual(['terms']);
      expect(Object.keys(terms?.responses ?? {}).sort()).toEqual([
        '200',
        '404',
      ]);
    });

    it('POST /auth/social/login 을 auth 태그와 200·400·401 응답으로 담는다', () => {
      const login = doc.paths['/auth/social/login']?.post;

      expect(login?.tags).toEqual(['auth']);
      expect(Object.keys(login?.responses ?? {}).sort()).toEqual([
        '200',
        '400',
        '401',
      ]);
    });

    it('로그인 요청 본문의 첫 예시는 테스트 계정 로그인이다 (기본값 그대로 Execute 하면 로그인된다)', () => {
      const examples =
        doc.paths['/auth/social/login']?.post.requestBody?.content[
          'application/json'
        ]?.examples ?? {};
      const [first] = Object.values(examples);

      expect(first?.value).toEqual({
        provider: DEV_TEST_PROVIDER,
        idToken: DEV_TEST_ID_TOKEN,
        deviceId: 'swagger',
      });
    });

    it('로그인 애플 예시에는 필수인 authorizationCode 가 있다', () => {
      const examples =
        doc.paths['/auth/social/login']?.post.requestBody?.content[
          'application/json'
        ]?.examples ?? {};
      const apple = Object.values(examples).find(
        (e) => e.value.provider === 'APPLE',
      );

      expect(apple?.value.authorizationCode).toEqual(expect.any(String));
    });

    it('POST /auth/token/refresh 는 200·400·401, 인증 없음', () => {
      const refresh = doc.paths['/auth/token/refresh']?.post;

      expect(refresh?.tags).toEqual(['auth']);
      expect(Object.keys(refresh?.responses ?? {}).sort()).toEqual([
        '200',
        '400',
        '401',
      ]);
      expect(refresh?.security).toBeUndefined();
    });

    it('POST /auth/logout 은 204·400·401 이고 Bearer 를 요구한다', () => {
      const logout = doc.paths['/auth/logout']?.post;

      expect(logout?.tags).toEqual(['auth']);
      expect(Object.keys(logout?.responses ?? {}).sort()).toEqual([
        '204',
        '400',
        '401',
      ]);
      expect(logout?.security).toEqual([{ bearer: [] }]);
    });

    it('GET·DELETE /users/me 는 users 태그, Bearer 필요, 401·404 를 담는다', () => {
      const get = doc.paths['/users/me']?.get;
      const del = doc.paths['/users/me']?.delete;

      expect(get?.tags).toEqual(['users']);
      expect(Object.keys(get?.responses ?? {}).sort()).toEqual([
        '200',
        '401',
        '404',
      ]);
      expect(get?.security).toEqual([{ bearer: [] }]);
      expect(del?.tags).toEqual(['users']);
      expect(Object.keys(del?.responses ?? {}).sort()).toEqual([
        '204',
        '401',
        '404',
      ]);
      expect(del?.security).toEqual([{ bearer: [] }]);
    });

    it('GET /todos/stats 200 응답 예시는 날짜 3개짜리 배열이다 (할 일이 없는 날 0 · 0 포함)', () => {
      const ok = doc.paths['/todos/stats']?.get?.responses['200'] as
        { content?: Record<string, { example?: unknown }> } | undefined;

      expect(ok?.content?.['application/json']?.example).toEqual([
        { date: '2026-11-22', totalCount: 2, completedCount: 1 },
        { date: '2026-11-23', totalCount: 0, completedCount: 0 },
        { date: '2026-11-24', totalCount: 3, completedCount: 3 },
      ]);
    });

    // 앱 개발자가 Swagger 만 보고 값의 의미를 알 수 있게 — 설명이 빠진 필드 · 파라미터가 없어야 한다
    it('모든 DTO 필드에 한 줄 설명이 있다', () => {
      const missing = Object.entries(doc.components.schemas ?? {}).flatMap(
        ([schema, { properties }]) =>
          Object.entries(properties ?? {})
            .filter(([, prop]) => !prop.description?.trim())
            .map(([field]) => `${schema}.${field}`),
      );
      const multiLine = Object.entries(doc.components.schemas ?? {}).flatMap(
        ([schema, { properties }]) =>
          Object.entries(properties ?? {})
            .filter(([, prop]) => prop.description?.includes('\n'))
            .map(([field]) => `${schema}.${field}`),
      );

      expect({ missing, multiLine }).toEqual({ missing: [], multiLine: [] });
    });

    it('모든 경로 · 쿼리 파라미터에 설명이 있다', () => {
      const missing = Object.entries(doc.paths).flatMap(([path, ops]) =>
        Object.entries(ops).flatMap(([method, op]) =>
          (op.parameters ?? [])
            .filter((p) => !p.description?.trim())
            .map((p) => `${method.toUpperCase()} ${path} ${p.in}:${p.name}`),
        ),
      );

      expect(missing).toEqual([]);
    });

    it('날짜 필드는 정한 설명을 쓴다', () => {
      const props = (schema: string) =>
        doc.components.schemas?.[schema]?.properties ?? {};
      const param = (path: string, name: string) =>
        doc.paths[path]?.get?.parameters?.find((p) => p.name === name)
          ?.description;

      expect({
        date: param('/todos', 'date'),
        createDueDate: props('CreateTodoRequestDto').dueDate?.description,
        startDate: param('/todos/stats', 'startDate'),
        endDate: param('/todos/stats', 'endDate'),
        title: props('CreateTodoRequestDto').title?.description,
        updateTitle: props('UpdateTodoRequestDto').title?.description,
      }).toEqual({
        date: '할 일 목록 조회 날짜',
        createDueDate: '할 일 등록 날짜',
        startDate: '할 일 조회 시작 날짜(YYYY-MM-DD)',
        endDate: '할 일 조회 마지막 날짜(YYYY-MM-DD)',
        title: '할 일 제목(HTML 제거 후 1~250자, 공백 거부)',
        updateTitle: '할 일 제목(HTML 제거 후 1~250자, 공백 거부)',
      });
    });

    const prop = (schema: string, field: string) =>
      doc.components.schemas?.[schema]?.properties?.[field];

    it('게스트 동기화 요청 예시는 월이 다른 할 일 3건이다', () => {
      const example = prop('SyncTodosRequestDto', 'todos')?.example as
        { dueDate: string }[] | undefined;

      expect(example).toHaveLength(3);
      expect(new Set(example?.map((t) => t.dueDate.slice(0, 7))).size).toBe(3);
    });

    // 요청에 직접 입력하는 값 — 예시가 없으면 Swagger UI 에 "string" 만 보인다 (enum · boolean 은 UI 가 채운다)
    it('요청 DTO 의 문자열 필드에는 예시가 있다', () => {
      const requests = [
        'SocialLoginRequestDto',
        'SessionRequestDto',
        'CreateTodoRequestDto',
        'UpdateTodoRequestDto',
        'SyncTodosRequestDto',
        'SyncTodoItemDto',
      ];
      const missing = requests.flatMap((schema) =>
        Object.entries(doc.components.schemas?.[schema]?.properties ?? {})
          .filter(
            ([, p]) =>
              p.type === 'string' && !p.enum && p.example === undefined,
          )
          .map(([field]) => `${schema}.${field}`),
      );

      expect(missing).toEqual([]);
    });

    it('응답의 자유 텍스트 · 토큰 필드에는 예시가 있다', () => {
      const fields: [string, string][] = [
        ['TodoResponseDto', 'title'],
        ['LoginUserDto', 'name'],
        ['UserMeResponseDto', 'name'],
        ['UserMeResponseDto', 'email'],
        ['SocialLoginResponseDto', 'accessToken'],
        ['SocialLoginResponseDto', 'refreshToken'],
        ['RefreshTokenResponseDto', 'accessToken'],
        ['RefreshTokenResponseDto', 'refreshToken'],
      ];

      expect(
        fields
          .filter(([s, f]) => prop(s, f)?.example === undefined)
          .map(([s, f]) => `${s}.${f}`),
      ).toEqual([]);
    });

    it('검증의 최대 길이를 문서에도 적는다', () => {
      expect({
        idToken: prop('SocialLoginRequestDto', 'idToken')?.maxLength,
        authorizationCode: prop('SocialLoginRequestDto', 'authorizationCode')
          ?.maxLength,
        name: prop('SocialLoginRequestDto', 'name')?.maxLength,
        refreshToken: prop('SessionRequestDto', 'refreshToken')?.maxLength,
        deviceId: prop('SessionRequestDto', 'deviceId')?.maxLength,
      }).toEqual({
        idToken: 8192,
        authorizationCode: 4096,
        name: 500,
        refreshToken: 128,
        deviceId: 128,
      });
    });

    it('deviceId 설명에 공백만은 거부한다고 적는다', () => {
      for (const schema of ['SocialLoginRequestDto', 'SessionRequestDto']) {
        expect(prop(schema, 'deviceId')?.description).toMatch(/공백/);
      }
    });

    it('소셜 제공자 enum 은 공유 스키마 SocialProvider 하나로 참조한다', () => {
      const refOf = (schema: string, field: string) => {
        const p = prop(schema, field);
        return p?.$ref ?? p?.allOf?.[0]?.$ref;
      };

      expect(doc.components.schemas?.SocialProvider?.enum).toEqual([
        'KAKAO',
        'APPLE',
        'GOOGLE',
      ]);
      expect([
        refOf('SocialLoginRequestDto', 'provider'),
        refOf('LoginUserDto', 'provider'),
        refOf('UserMeResponseDto', 'provider'),
      ]).toEqual(Array(3).fill('#/components/schemas/SocialProvider'));
    });

    // 이름만 보고 용도를 알 수 있게 — 요청은 …RequestDto, 응답은 …ResponseDto (쿼리 DTO 는 스키마가 아니라 파라미터로 풀린다)
    it('DTO 스키마 이름은 RequestDto · ResponseDto 규칙을 따른다', () => {
      expect(Object.keys(doc.components.schemas ?? {}).sort()).toEqual(
        [
          'ChangeCompletionRequestDto',
          'CompletionResponseDto',
          'CreateTodoRequestDto',
          'ErrorResponseDto',
          'HealthResponseDto',
          'LoginUserDto',
          'RefreshTokenResponseDto',
          'SessionRequestDto',
          'SocialLoginRequestDto',
          'SocialLoginResponseDto',
          'SocialProvider',
          'TermResponseDto',
          'TodoResponseDto',
          'TodoStatsDayResponseDto',
          'SyncTodoItemDto',
          'SyncTodosRequestDto',
          'SyncTodosResponseDto',
          'UpdateTodoRequestDto',
          'UserMeResponseDto',
        ].sort(),
      );
    });

    it('Postman 컬렉션(docs/postman)은 문서의 모든 API 를 빠짐없이 담는다 — API 를 추가 · 변경하면 컬렉션도 고친다', () => {
      interface Item {
        item?: Item[];
        request?: { method: string; url: { raw: string } };
      }
      const collect = (items: Item[]): string[] =>
        items.flatMap((it) =>
          it.item
            ? collect(it.item)
            : it.request
              ? [
                  `${it.request.method} ${
                    it.request.url.raw.replace('{{baseUrl}}', '').split('?')[0]
                  }`.replace(/\{\{(\w+)\}\}/g, '{$1}'),
                ]
              : [],
        );
      const collection = JSON.parse(
        readFileSync(
          join(__dirname, '../docs/postman/harukok.postman_collection.json'),
          'utf8',
        ),
      ) as { item: Item[] };
      const documented = Object.entries(doc.paths).flatMap(([path, ops]) =>
        Object.keys(ops).map((method) => `${method.toUpperCase()} ${path}`),
      );

      expect(collect(collection.item).sort()).toEqual(documented.sort());
    });

    it('Bearer 인증 스키마를 등록한다', () => {
      expect(doc.components.securitySchemes?.bearer?.scheme).toBe('bearer');
    });
  });
});
