// The English build substitutes the language literal at compile time.
export const language: string = 'zh-CN';
export const english = language === 'en';
export const pageNumber = (n: number) => (english ? `Page ${n}` : `第${n}页`);
