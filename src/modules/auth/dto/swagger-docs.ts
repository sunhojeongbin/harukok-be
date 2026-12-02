// Swagger 문서용 공용 값 — 모두 가짜 예시다 (실제 토큰 · 개인 정보 아님, CLAUDE.md 5장)
import { DEV_TEST_ID_TOKEN, DEV_TEST_PROVIDER } from '../social/dev-test-login';
import { SOCIAL_PROVIDERS } from '../social/social-identity';

/** 제공자 enum 을 공유 스키마 하나(SocialProvider)로 등록해 여러 DTO 가 참조하게 한다 */
export const SOCIAL_PROVIDER_SCHEMA = {
  enum: SOCIAL_PROVIDERS,
  enumName: 'SocialProvider',
} as const;

export const EXAMPLE = {
  /** JWT 모양의 가짜 값 — 서명이 없어 실제로는 통과하지 않는다 */
  accessToken:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTcwMDAtODAwMC0wMDAwMDAwMDAwMDEifQ.fake-signature',
  /** 실제 리프레시 토큰과 같은 길이(43자 base64url)의 가짜 값 */
  refreshToken: 'ZmFrZS1yZWZyZXNoLXRva2VuLWZvci1zd2FnZ2VyISE',
  /** 개발 전용 테스트 로그인 토큰 (docs/guides/swagger-social-login.md) */
  idToken: DEV_TEST_ID_TOKEN,
  authorizationCode: 'fake-apple-authorization-code',
  deviceId: 'swagger',
  name: '홍길동',
  email: 'user@example.com',
} as const;

/**
 * POST /auth/social/login 요청 본문 예시. 첫 번째가 Swagger 의 기본 선택이다.
 * provider 는 enum 공유 스키마($ref)라 속성 예시가 무시되고 첫 값(KAKAO)이 채워진다 —
 * 그래서 본문 수준 예시로 테스트 로그인(GOOGLE + 테스트 토큰)을 기본값으로 둔다.
 */
export const SOCIAL_LOGIN_EXAMPLES = {
  devTestLogin: {
    summary: '테스트 계정 로그인 (DEV_TEST_LOGIN=true 일 때만)',
    value: {
      provider: DEV_TEST_PROVIDER,
      idToken: DEV_TEST_ID_TOKEN,
      deviceId: EXAMPLE.deviceId,
    },
  },
  kakao: {
    summary: '카카오 (실제 id_token 필요)',
    value: {
      provider: 'KAKAO',
      idToken: 'fake-kakao-id-token',
      deviceId: EXAMPLE.deviceId,
    },
  },
  apple: {
    summary: '애플 (실제 identityToken · authorizationCode 필요)',
    value: {
      provider: 'APPLE',
      idToken: 'fake-apple-identity-token',
      authorizationCode: EXAMPLE.authorizationCode,
      name: EXAMPLE.name,
      deviceId: EXAMPLE.deviceId,
    },
  },
};
