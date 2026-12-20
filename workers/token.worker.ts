import { Tiktoken } from 'js-tiktoken/lite';
self.onmessage = async ({ data }: MessageEvent<{ text: string; encoding: string }>) => {
  try {
    const ranks =
      data.encoding === 'o200k_base'
        ? await import('js-tiktoken/ranks/o200k_base')
        : await import('js-tiktoken/ranks/cl100k_base');
    const encoder = new Tiktoken(ranks.default);
    self.postMessage(encoder.encode(data.text, [], []).length);
  } catch {
    self.postMessage(-1);
  }
};
