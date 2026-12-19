// Smart Paste 只在当前页面的内存中传递，不把内容放进网址或统计事件。
let pending: string | undefined;
let timeout: ReturnType<typeof setTimeout> | undefined;

export function sendJson(value: string) {
  pending = value;
  clearTimeout(timeout);
  timeout = setTimeout(() => { pending = undefined; }, 30000);
  window.dispatchEvent(new Event('bayaba:json'));
}

export function takeJson() {
  const value = pending;
  pending = undefined;
  clearTimeout(timeout);
  return value;
}
