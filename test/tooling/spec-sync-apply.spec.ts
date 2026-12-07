import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { applySpecEdits } from '../../scripts/spec-apply.cjs';

describe('applySpecEdits (spec-sync 스킬)', () => {
  let dir: string;
  const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf8');

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-sync-'));
    fs.writeFileSync(path.join(dir, '01-api.md'), '가\n나\n다\n');
    fs.writeFileSync(path.join(dir, '00-feature-spec.md'), '하나 둘 둘\n');
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('바꿀 문장이 정확히 1번씩 있으면 모두 바꿔 쓴다', () => {
    const result = applySpecEdits(dir, {
      '01-api.md': [
        { old: '가\n', new: '가\n가-1\n' },
        { old: '다', new: '라' },
      ],
    });

    expect(result).toEqual({ ok: true, written: ['01-api.md'] });
    expect(read('01-api.md')).toBe('가\n가-1\n나\n라\n');
  });

  it('check 이면 검사만 하고 쓰지 않는다', () => {
    const result = applySpecEdits(
      dir,
      { '01-api.md': [{ old: '나', new: '바뀜' }] },
      { check: true },
    );

    expect(result).toEqual({ ok: true, written: [] });
    expect(read('01-api.md')).toBe('가\n나\n다\n');
  });

  it.each([
    ['없는 문장', { '01-api.md': [{ old: '없음', new: 'x' }] }, /0번/],
    [
      '두 번 있는 문장',
      { '00-feature-spec.md': [{ old: '둘', new: 'x' }] },
      /2번/,
    ],
    ['없는 파일', { '09-none.md': [{ old: 'a', new: 'b' }] }, /09-none\.md/],
    ['폴더 밖 경로', { '../secret.md': [{ old: 'a', new: 'b' }] }, /파일 이름/],
  ])('%s 가 하나라도 있으면 어떤 파일도 쓰지 않는다', (_l, edits, message) => {
    const result = applySpecEdits(dir, {
      '01-api.md': [{ old: '가', new: '먼저 바꿀 것' }],
      ...edits,
    });

    expect(result).toEqual({
      ok: false,
      error: expect.stringMatching(message) as unknown,
    });
    expect(read('01-api.md')).toBe('가\n나\n다\n');
  });

  it('앞선 수정이 만든 문장도 다음 수정이 찾을 수 있다 (순서대로 적용)', () => {
    const result = applySpecEdits(dir, {
      '01-api.md': [
        { old: '나', new: '새 문장' },
        { old: '새 문장', new: '최종' },
      ],
    });

    expect(result.ok).toBe(true);
    expect(read('01-api.md')).toBe('가\n최종\n다\n');
  });
});
