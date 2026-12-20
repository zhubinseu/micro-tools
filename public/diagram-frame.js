// Executed in an opaque-origin sandbox. No network or parent DOM access.
mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  maxTextSize: 20000,
  maxEdges: 400,
  suppressErrorRendering: true,
});
window.addEventListener(
  'message',
  async (event) => {
    if (event.source !== parent || typeof event.data !== 'string') return;
    try {
      const { svg } = await mermaid.render('diagram', event.data);
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const root = doc.documentElement;
      if (root.localName !== 'svg') throw Error();
      const rect = root.viewBox.baseVal;
      if (!(rect.width > 0 && rect.height > 0)) throw Error();
      root.setAttribute('width', String(rect.width));
      root.setAttribute('height', String(rect.height));
      parent.postMessage({ svg: new XMLSerializer().serializeToString(root) }, '*');
    } catch (e) {
      const line = String(e).match(/line\s+(\d+)/i);
      parent.postMessage({ error: true, line: line ? Number(line[1]) : 0 }, '*');
    }
  },
  { once: true },
);
parent.postMessage({ ready: true }, '*');
