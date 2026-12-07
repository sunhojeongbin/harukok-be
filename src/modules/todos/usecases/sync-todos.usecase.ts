import { Inject, Injectable } from '@nestjs/common';
import { BusinessException } from '../../../common/errors/business.exception';
import { UsersErrors } from '../../users/errors/users.errors';
import type {
  SyncTodosRequestDto,
  SyncTodosResponseDto,
} from '../dto/todo.dto';
import { TODOS_STORE, type TodosStore } from '../repositories/todos.store';

/** POST /todos/sync — API 설계서 4장 14번. 로그인 직후 게스트 할 일 일괄 업로드 (재전송 안전) */
@Injectable()
export class SyncTodosUseCase {
  constructor(@Inject(TODOS_STORE) private readonly store: TodosStore) {}

  async execute(
    userId: string,
    body: SyncTodosRequestDto,
  ): Promise<SyncTodosResponseDto> {
    const syncedCount = await this.store.sync(userId, body.todos);
    if (syncedCount === null)
      throw new BusinessException(UsersErrors.USER_NOT_FOUND);
    return { syncedCount };
  }
}
