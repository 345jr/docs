const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function integerLength(head: string): number | null {
  if (head >= 'a' && head <= 'z') return head.charCodeAt(0) - 97 + 2;
  if (head >= 'A' && head <= 'Z') return 90 - head.charCodeAt(0) + 2;
  return null;
}

export function isValidOrderKey(key: string): boolean {
  if (!key) return false;
  if (key === `A${'0'.repeat(26)}`) return false;
  for (let i = 0; i < key.length; i += 1) {
    if (!BASE62.includes(key[i])) return false;
  }
  const length = integerLength(key[0]);
  if (length === null || length > key.length) return false;
  return !key.slice(length).endsWith('0');
}

export type SceneIssue = {
  message: string;
  detail: string;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function findSceneIssue(content: string): SceneIssue | null {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (err) {
    return {
      message: '白板内容不是合法的 JSON',
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  if (!isPlainObject(data)) {
    return {message: '白板内容结构不正确', detail: '顶层必须是对象'};
  }

  if (!Array.isArray(data.elements)) {
    return {message: '白板内容结构不正确', detail: '缺少 elements 数组'};
  }

  for (const key of ['appState', 'files']) {
    const value = data[key];
    if (value !== undefined && !isPlainObject(value)) {
      return {message: '白板内容结构不正确', detail: `${key} 必须是对象`};
    }
  }

  const problems: string[] = [];
  data.elements.forEach((raw: unknown, index: number) => {
    const label = `第 ${index + 1} 个元素`;
    if (!isPlainObject(raw)) {
      problems.push(`${label}不是对象`);
      return;
    }
    const id = typeof raw.id === 'string' && raw.id ? raw.id : label;
    if (typeof raw.id !== 'string' || !raw.id) problems.push(`${label}缺少 id`);
    if (typeof raw.type !== 'string' || !raw.type) problems.push(`${id} 缺少 type`);
    const orderKey = raw.index;
    if (orderKey !== undefined && orderKey !== null) {
      if (typeof orderKey !== 'string' || !isValidOrderKey(orderKey)) {
        problems.push(`${id} 的排序键 ${String(orderKey)} 不合法`);
      }
    }
  });

  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join('；');
    const more = problems.length > 5 ? ` 等 ${problems.length} 处问题` : '';
    return {message: '白板数据里有不合法的元素', detail: shown + more};
  }

  return null;
}
