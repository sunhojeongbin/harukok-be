'use strict';
// docs/spec 사본에 문장 치환 목록(JSON)을 적용한다. spec-sync 스킬이 쓴다.
//   node scripts/spec-apply.cjs <edits.json> --check   → 검사만 (Claude 가 실행)
//   node scripts/spec-apply.cjs <edits.json>           → 실제로 쓴다 (사람이 실행)
// edits.json: { "01-api.md": [{ "old": "바꿀 문장", "new": "새 문장" }, ...], ... }
// 바꿀 문장은 파일에 정확히 1번 있어야 한다. 하나라도 어긋나면 아무 파일도 쓰지 않는다.
const fs = require('node:fs');
const path = require('node:path');

const SAFE_NAME = /^[\w.-]+\.md$/;

function count(text, needle) {
  let n = 0;
  for (
    let i = text.indexOf(needle);
    i !== -1;
    i = text.indexOf(needle, i + needle.length)
  )
    n++;
  return n;
}

function applySpecEdits(specDir, edits, { check = false } = {}) {
  const results = {};
  for (const [name, list] of Object.entries(edits)) {
    if (!SAFE_NAME.test(name)) {
      return {
        ok: false,
        error: `파일 이름이 올바르지 않다: ${name} (docs/spec 안의 .md 이름만)`,
      };
    }
    const file = path.join(specDir, name);
    if (!fs.existsSync(file)) return { ok: false, error: `없는 파일: ${name}` };
    let text = fs.readFileSync(file, 'utf8');
    for (const [i, { old, new: next }] of list.entries()) {
      const n = count(text, old);
      if (n !== 1) {
        return {
          ok: false,
          error: `${name} ${i + 1}번째 수정: 바꿀 문장이 ${n}번 나온다 (1번이어야 함) — ${JSON.stringify(old.slice(0, 60))}`,
        };
      }
      text = text.replace(old, () => next);
    }
    results[name] = text;
  }
  if (check) return { ok: true, written: [] };
  for (const [name, text] of Object.entries(results)) {
    fs.writeFileSync(path.join(specDir, name), text, 'utf8');
  }
  return { ok: true, written: Object.keys(results) };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const editsFile = args.find((a) => !a.startsWith('--'));
  if (!editsFile) {
    console.error('사용법: node spec-apply.cjs <edits.json> [--check]');
    process.exit(1);
  }
  const specDir = path.join(process.cwd(), 'docs', 'spec');
  const result = applySpecEdits(
    specDir,
    JSON.parse(fs.readFileSync(editsFile, 'utf8')),
    { check },
  );
  if (!result.ok) {
    console.error(`중단: ${result.error}\n아무 파일도 쓰지 않았다.`);
    process.exit(1);
  }
  if (check)
    console.log(
      '검사 통과: 모든 문장이 정확히 1번씩 있다 (파일은 쓰지 않았다)',
    );
  else {
    for (const name of result.written) console.log(`갱신: docs/spec/${name}`);
    console.log('다음: git diff docs/spec 으로 확인 후 커밋');
  }
}

module.exports = { applySpecEdits };
