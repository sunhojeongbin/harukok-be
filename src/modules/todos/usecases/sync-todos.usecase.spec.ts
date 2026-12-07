// SyncTodosUseCase — 성공 / NOT_FOUND / 권한 / 저장 실패 (CLAUDE.md 5장)
import {
  fakeStore,
  TODO_ID,
  USER,
} from '../../../../test/fixtures/fake-todos-store';
import { BusinessException } from '../../../common/errors/business.exception';
import { UsersErrors } from '../../users/errors/users.errors';
import { SyncTodosUseCase } from './sync-todos.usecase';

const DB_DOWN = new Error('fake db down');

describe('SyncTodosUseCase', () => {
  const item = {
    id: TODO_ID,
    title: '가짜 할 일',
    dueDate: '2026-11-17',
    completed: true,
  };
  const body = { todos: [item] };

  it('성공: 저장소가 센 건수를 syncedCount 로 돌려준다', async () => {
    const store = fakeStore({ sync: jest.fn().mockResolvedValue(3) });

    await expect(
      new SyncTodosUseCase(store).execute(USER, body),
    ).resolves.toEqual({ syncedCount: 3 });
    expect(store.sync).toHaveBeenCalledWith(USER, [item]);
  });

  it('NOT_FOUND 계열: 전부 이미 있으면(재전송) 0 — 오류가 아니다', async () => {
    const store = fakeStore({ sync: jest.fn().mockResolvedValue(0) });

    await expect(
      new SyncTodosUseCase(store).execute(USER, body),
    ).resolves.toEqual({ syncedCount: 0 });
  });

  it('NOT_FOUND: 사용자가 없으면(탈퇴 후 남은 토큰) USER_NOT_FOUND', async () => {
    const store = fakeStore({ sync: jest.fn().mockResolvedValue(null) });
    const result = new SyncTodosUseCase(store).execute(USER, body);

    await expect(result).rejects.toBeInstanceOf(BusinessException);
    await expect(result).rejects.toMatchObject({
      definition: UsersErrors.USER_NOT_FOUND,
    });
  });

  it('권한: Bearer 사용자의 할 일로 저장한다', async () => {
    const store = fakeStore({ sync: jest.fn().mockResolvedValue(1) });

    await new SyncTodosUseCase(store).execute('fake-bearer-user', body);

    expect((store.sync.mock.calls[0] as unknown[])[0]).toBe('fake-bearer-user');
  });

  it('저장 실패: 그대로 전파한다', async () => {
    const store = fakeStore({ sync: jest.fn().mockRejectedValue(DB_DOWN) });

    await expect(new SyncTodosUseCase(store).execute(USER, body)).rejects.toBe(
      DB_DOWN,
    );
  });
});
