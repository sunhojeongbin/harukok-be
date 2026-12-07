import { Transform } from 'class-transformer';

// 태그로 보이는 것만 지운다: '<' 뒤에 글자·'/'·'!' 가 와야 태그다 ("a < b > c" 같은 부등호는 남긴다).
// 태그 안에 '<' 를 허용하지 않아 한 번 훑는 데 선형 시간이다 ([^>]* 이면 '<a<a<a…' 에서 제곱으로 느려진다)
const TAG = /<[a-zA-Z/!][^<>]*>/g;
const TAG_NAME_START = /[a-zA-Z/!]/;

/**
 * 태그 시작이 남지 않게 한다: 글자·'/'·'!' 바로 앞에 오는 '<' 를 연달아 있는 것까지 모두 지운다.
 * 하나만 지우면 '<<a' 가 '<a' 로 되살아난다. 정규식 대신 한 번 훑어 선형 시간을 보장한다
 */
function removeTagStarts(value: string): string {
  let out = '';
  let i = 0;
  while (i < value.length) {
    if (value[i] !== '<') {
      out += value[i++];
      continue;
    }
    let j = i;
    while (j < value.length && value[j] === '<') j++;
    if (j >= value.length || !TAG_NAME_START.test(value[j]))
      out += value.slice(i, j);
    i = j;
  }
  return out;
}

/**
 * 자유 텍스트에서 HTML 태그를 지우고 앞뒤 공백을 자른다 (보안 점검 #1).
 * 태그는 한 번만 지우고, 겹친 태그('<<script>script>')가 지워지며 다시 생긴 태그 시작은 removeTagStarts 가 없앤다.
 * 반복해서 지우지 않는다 — '<a<a…>>' 처럼 겹친 입력에서 반복 횟수가 길이만큼 늘어 제곱 시간이 된다
 */
export function stripHtml(value: string): string {
  return removeTagStarts(value.replace(TAG, '')).trim();
}

/** DTO 문자열 필드에 stripHtml 을 적용한다. 문자열이 아니면 그대로 둔다(타입 검증이 거부). */
export function StripHtml(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? stripHtml(value) : value,
  );
}
