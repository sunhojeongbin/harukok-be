import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEV_TEST_ID_TOKEN,
  DEV_TEST_PROVIDER,
} from '../../src/modules/auth/social/dev-test-login';

// docs/postman 의 컬렉션 · 환경 파일이 앱 상수 · 엔드포인트와 어긋나지 않는지 대조한다
const DIR = join(__dirname, '../../docs/postman');

interface PostmanItem {
  name: string;
  item?: PostmanItem[];
  request?: {
    method: string;
    url: { raw: string };
    body?: { raw?: string };
  };
  event?: { listen: string; script: { exec: string[] } }[];
}

interface FlatRequest {
  name: string;
  method: string;
  path: string;
  body: Record<string, unknown>;
  testScript: string;
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(DIR, file), 'utf8')) as T;
}

function flatten(items: PostmanItem[]): FlatRequest[] {
  return items.flatMap((it) => {
    if (it.item) return flatten(it.item);
    if (!it.request) return [];
    const path = it.request.url.raw
      .replace('{{baseUrl}}', '')
      .split('?')[0]
      .replace('{{todoId}}', ':todoId');
    const raw = it.request.body?.raw;
    return [
      {
        name: it.name,
        method: it.request.method,
        path,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {},
        testScript: (it.event ?? [])
          .filter((e) => e.listen === 'test')
          .flatMap((e) => e.script.exec)
          .join('\n'),
      },
    ];
  });
}

const collection = readJson<{
  item: PostmanItem[];
  auth: { type: string; bearer: { key: string; value: string }[] };
}>('harukok.postman_collection.json');
const environment = readJson<{ values: { key: string; value: string }[] }>(
  'harukok.local.postman_environment.json',
);
const requests = flatten(collection.item);
const find = (method: string, path: string): FlatRequest => {
  const r = requests.find((x) => x.method === method && x.path === path);
  if (!r) throw new Error(`컬렉션에 ${method} ${path} 가 없다`);
  return r;
};
const envValue = (key: string) =>
  environment.values.find((v) => v.key === key)?.value;

describe('Postman 컬렉션 (docs/postman)', () => {
  it('엔드포인트 15개를 빠짐없이 담는다', () => {
    expect(requests.map((r) => `${r.method} ${r.path}`).sort()).toEqual(
      [
        'GET /health',
        'GET /terms',
        'POST /auth/social/login',
        'POST /auth/token/refresh',
        'POST /auth/logout',
        'GET /users/me',
        'DELETE /users/me',
        'GET /todos/stats',
        'GET /todos',
        'POST /todos',
        'PATCH /todos/:todoId',
        'PATCH /todos/:todoId/completion',
        'DELETE /todos/:todoId',
        'POST /todos/:todoId/restore',
        'POST /todos/sync',
      ].sort(),
    );
  });

  it('로그인 본문은 앱의 테스트 로그인 값과 같다', () => {
    const { body } = find('POST', '/auth/social/login');

    expect(body.provider).toBe(DEV_TEST_PROVIDER);
    expect(body.idToken).toBe(DEV_TEST_ID_TOKEN);
  });

  it('로그인 · 재발급 · 로그아웃은 같은 {{deviceId}} 를 쓴다', () => {
    for (const path of [
      '/auth/social/login',
      '/auth/token/refresh',
      '/auth/logout',
    ]) {
      expect(find('POST', path).body.deviceId).toBe('{{deviceId}}');
    }
  });

  it('재발급 · 로그아웃은 저장된 {{refreshToken}} 을 보낸다', () => {
    for (const path of ['/auth/token/refresh', '/auth/logout']) {
      expect(find('POST', path).body.refreshToken).toBe('{{refreshToken}}');
    }
  });

  it('로그인 · 재발급은 accessToken · refreshToken 을 모두 환경 변수에 저장한다', () => {
    for (const path of ['/auth/social/login', '/auth/token/refresh']) {
      const { testScript } = find('POST', path);
      expect(testScript).toContain("pm.environment.set('accessToken'");
      expect(testScript).toContain("pm.environment.set('refreshToken'");
    }
  });

  it('할 일 등록은 응답 id 를 todoId 에 저장한다', () => {
    expect(find('POST', '/todos').testScript).toContain(
      "pm.environment.set('todoId'",
    );
  });

  it('컬렉션 인증은 Bearer {{accessToken}} 이다', () => {
    expect(collection.auth.type).toBe('bearer');
    expect(collection.auth.bearer).toContainEqual(
      expect.objectContaining({ key: 'token', value: '{{accessToken}}' }),
    );
  });

  it('커밋된 환경 파일의 토큰 · todoId 는 비어 있다 (실제 토큰 커밋 방지)', () => {
    expect(envValue('accessToken')).toBe('');
    expect(envValue('refreshToken')).toBe('');
    expect(envValue('todoId')).toBe('');
    expect(envValue('baseUrl')).toBe('http://localhost:3000');
    expect(envValue('deviceId')).toBe('postman');
  });
});
