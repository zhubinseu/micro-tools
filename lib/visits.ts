import { reportVisit } from './audience';
const key = 'bayaba.visit.v1';
export const optOut = 'bayaba.analytics.off';
const idle = 30 * 60_000;
const retention = 90 * 86400_000;
export function eligible() {
  if (
    location.hostname !== 'bayaba.top' ||
    navigator.webdriver ||
    /bot\b|crawler|spider|headless|lighthouse|pagespeed|bingpreview|slurp/i.test(navigator.userAgent) ||
    navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
  )
    return false;
  try {
    return localStorage.getItem(optOut) !== '1';
  } catch {
    return false;
  }
}
type State = { last: number; previous: boolean; sent: string[] };
type Send = (name: string, data: { category: string; label: string }) => void;
const toolFromPath = () => location.pathname.match(/^\/(?:en\/)?tools\/([a-z0-9-]+)\/?$/)?.[1];
let observe: ((stage: string, id: string, category: string, sample: boolean) => void) | undefined;
export function observeTool(stage: string, id: string, category: string, sample: boolean) {
  observe?.(stage, id, category, sample);
}

export function listen(send: Send) {
  let input = '',
    interacted = false,
    elapsed = 0,
    visibleSince = document.hidden ? 0 : Date.now();
  let lastAction = 0,
    lastTick = 0;
  let timer: number | undefined;
  const controller = new AbortController();
  const options = { capture: true, passive: true, signal: controller.signal };
  function record(active: boolean, id = '', category = '', success = false) {
    if (!eligible()) return;
    const now = Date.now();
    let state: State;
    try {
      const old = JSON.parse(localStorage.getItem(key) || 'null') as State | null;
      state =
        old && now >= old.last && now - old.last < idle && Array.isArray(old.sent)
          ? old
          : {
              last: now,
              previous: !!old && now - old.last < retention && old.sent.includes('human_visit/site'),
              sent: [],
            };
    } catch {
      state = { last: now, previous: false, sent: [] };
    }
    const queue: Array<() => void> = [];
    function once(name: string, label = 'site', group = 'visit') {
      const mark = name + '/' + label;
      if (state.sent.includes(mark)) return;
      state.sent.push(mark);
      queue.push(() => send(name, { category: group, label }));
    }
    once('human_visit');
    if (state.previous) once('return_visit');
    if (active) once('effective_visit');
    if (id) once('real_tool_use', id, category);
    if (success) once('tool_success', id, category);
    state.last = now;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      return;
    }
    reportVisit(active, id, success);
    queue.forEach((fn) => fn());
  }
  function tick() {
    clearTimeout(timer);
    if (!visibleSince || !interacted || document.hidden) return;
    const age = elapsed + Date.now() - visibleSince;
    if (age >= 5000) record(age >= 10000);
    if (age < 10000) timer = window.setTimeout(tick, (age < 5000 ? 5000 : 10000) - age);
  }
  function visibility() {
    clearTimeout(timer);
    if (document.hidden) {
      if (visibleSince) elapsed += Date.now() - visibleSince;
      visibleSince = 0;
    } else {
      visibleSince = Date.now();
      if (Date.now() - lastAction >= idle) {
        elapsed = 0;
        interacted = false;
        input = '';
      }
      tick();
    }
  }
  function activity(e: Event) {
    if (!e.isTrusted || document.hidden || !(e.target instanceof Element)) return;
    if (e.target.closest('[data-sample]')) {
      input = '';
      return;
    }
    if (
      e instanceof KeyboardEvent &&
      (e.repeat || e.isComposing || ['Shift', 'Alt', 'Control', 'Meta'].includes(e.key))
    )
      return;
    const now = Date.now();
    if (lastAction && now - lastAction >= idle) {
      elapsed = 0;
      visibleSince = now;
      input = '';
      interacted = false;
    }
    const first = !interacted;
    interacted = true;
    const tool = e.target.closest<HTMLElement>('[data-visit-tool]');
    const id = tool?.dataset.visitTool;
    const file = e.type === 'change' && e.target instanceof HTMLInputElement && !!e.target.files?.length;
    const drop = e instanceof DragEvent && !!e.dataTransfer?.files.length;
    const typed =
      e.type === 'input' &&
      (!(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) ||
        e.target.value.length > 0) &&
      (e.target.matches('textarea,input[type="text"],input:not([type]),[contenteditable="true"]') ||
        !!e.target.closest('[contenteditable="true"]'));
    if (id && tool && (file || drop || (typed && !/^(image-|pdf-|icon-|id-photo)/.test(id)))) {
      if (input !== id || now - lastAction > 30000) record(true, id, tool.dataset.visitCategory);
      input = id;
    }
    if (first || now - lastTick > 30000) {
      lastTick = now;
      tick();
    }
    lastAction = now;
  }
  observe = (stage, id, category, sample) => {
    if (stage === 'tool_viewed') {
      input = '';
      return;
    }
    if (id !== toolFromPath() || !lastAction || Date.now() - lastAction >= idle || sample) return;
    if (
      stage === 'tool_started' &&
      (category === 'quiz' || (id === 'image-to-text' && input !== id) || id === 'physics-configurator' || id === 'heavy-compute-demo') &&
      !document.hidden
    ) {
      input = id;
      record(true, id, category);
    }
    if (stage === 'tool_completed' && input === id) record(true, id, category, true);
  };
  for (const event of ['pointerdown', 'keydown', 'wheel', 'input', 'change', 'drop', 'touchstart'])
    document.addEventListener(event, activity, options);
  document.addEventListener('visibilitychange', visibility, options);
  window.addEventListener(
    'storage',
    (e) => {
      if (e.key === optOut && e.newValue === '1') {
        clearTimeout(timer);
        controller.abort();
        observe = undefined;
      }
    },
    options,
  );
  return () => {
    clearTimeout(timer);
    controller.abort();
    observe = undefined;
  };
}
