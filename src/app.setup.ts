import { INestApplication, ValidationPipe } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { BusinessException } from './common/errors/business.exception';
import { CommonErrors } from './common/errors/common.errors';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';

/** main.ts 와 e2e 가 같은 전역 설정을 쓰도록 한 곳에 모은다. */
export function configureApp(app: INestApplication): void {
  // 보안 헤더 + X-Powered-By 제거 (보안 점검 #8). JSON API 라 CSP 는 끈다 — 켜면 Swagger UI 의 인라인 스크립트가 막힌다
  app.use(helmet({ contentSecurityPolicy: false }));
  // 전역 JSON 한도는 기본 100KB 그대로 두고, 게스트 동기화만 1MB (250자 한글 × 500건 ≈ 450KB).
  // Nest 기본 파서보다 먼저 등록되므로 이 경로는 여기서 파싱되고 기본 파서는 건너뛴다.
  // 래퍼로 감싸는 이유: Nest 는 이름이 'jsonParser' 인 미들웨어가 있으면 전역 기본 파서를 아예 등록하지 않는다
  const syncTodosJson = json({ limit: '1mb' });
  app.use(
    '/todos/sync',
    function syncTodosBodyParser(
      req: Request,
      res: Response,
      next: NextFunction,
    ) {
      syncTodosJson(req, res, next);
    },
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: () =>
        new BusinessException(CommonErrors.VALIDATION_FAILED),
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableShutdownHooks();
}
