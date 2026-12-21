'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { track } from '@/lib/analytics';

export function event(stage: string, format: string, embedded = false) {
  if (embedded) {
    track('ocr_speech_' + stage, { label: 'image-to-text', category: 'media', result_type: format });
    return;
  }
  track('tool_' + stage, { label: 'text-to-speech', category: 'ai', result_type: format });
}
function split(text: string) {
  const chunks: string[] = [];
  for (const line of text.split(/\n+/)) {
    let chunk = '';
    for (const char of line.trim()) {
      chunk += char;
      if (
        chunk.length >= 150 ||
        (/[。！？!?；;]/.test(char) && chunk.length >= 30) ||
        (/\s/.test(char) && (chunk.length >= 110 || /\.\s$/.test(chunk)))
      ) {
        if (chunk.trim()) chunks.push(chunk.trim());
        chunk = '';
      }
    }
    if (chunk.trim()) chunks.push(chunk.trim());
  }
  return chunks;
}
export function useReader(
  text: string,
  language: string,
  rate: number,
  sample: boolean,
  embedded = false,
) {
  const chunks = useMemo(() => split(text), [text]);
  const [voices, list] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceId, select] = useState('');
  const [volume, volumeTo] = useState(1);
  const [gap, setGap] = useState(250);
  const [index, seek] = useState(0);
  const [state, set] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [error, warn] = useState(false);
  const serial = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const player = window.speechSynthesis;
  const supported = !!player && !!window.SpeechSynthesisUtterance;
  const voice =
    voices.find((v) => v.voiceURI === voiceId) ||
    voices.find((v) => v.localService && v.lang.toLowerCase().startsWith(language.slice(0, 2))) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(language.slice(0, 2)));
  const settings = useRef({ voice, volume, rate, gap });
  settings.current = { voice, volume, rate, gap };
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const [trialPlaying, audition] = useState(false);
  const paused = useRef(false);
  useEffect(() => {
    if (!player) return;
    const refresh = () => list(player.getVoices());
    refresh();
    player.addEventListener('voiceschanged', refresh);
    const cancel = () => {
      serial.current++;
      clearTimeout(timer.current);
      active.current = null;
      pending.current = null;
      paused.current = false;
      player.cancel();
      set('idle');
      audition(false);
    };
    window.addEventListener('pagehide', cancel);
    return () => {
      cancel();
      player.removeEventListener('voiceschanged', refresh);
      window.removeEventListener('pagehide', cancel);
    };
  }, [player]);
  function stop() {
    serial.current++;
    clearTimeout(timer.current);
    active.current = null;
    pending.current = null;
    audition(false);
    player?.cancel();
    paused.current = false;

    set('idle');
    warn(false);
  }
  function say(i: number, token: number, trial = false, retry = false) {
    if (serial.current !== token) return;

    const s = settings.current;
    const u = new SpeechSynthesisUtterance(
      trial ? (language === 'zh-CN' ? '欢迎使用朗读助手。' : 'Welcome to Bayaba Reader.') : chunks[i],
    );
    u.lang = s.voice?.lang || language;
    if (s.voice) u.voice = s.voice;
    u.rate = s.rate;
    u.volume = s.volume;
    const format = trial || sample ? 'sample' : 'browser';
    // Hold a strong reference and ignore duplicate or late events.
    active.current = u;
    const current = () => serial.current === token && active.current === u;
    let started = false,
      idleSince = 0;
    function advance() {
      if (serial.current !== token || paused.current) return;
      const run = pending.current;
      pending.current = null;
      run?.();
    }
    function finish(failed = false, transient = false) {
      if (!current()) return;
      clearTimeout(timer.current);
      active.current = null;
      if (failed && transient && !retry && !trial) {
        pending.current = () => say(i, token, false, true);
        timer.current = setTimeout(advance, 400);
        return;
      }
      if (failed || trial || i + 1 >= chunks.length) {
        set('idle');
        audition(false);
        if (failed) {
          warn(true);
          event('failed', format, embedded);
        } else if (!trial) seek(0);
        return;
      }
      pending.current = () => say(i + 1, token);
      timer.current = setTimeout(advance, settings.current.gap);
    }
    // Some devices omit end. Advance only after playback followed by
    // sustained idle. Never estimate speech duration from text length.
    function check() {
      if (!current()) return;
      if (paused.current || player.paused || player.speaking || player.pending) {
        if (player.speaking) started = true;
        idleSince = 0;
      } else if (player.speaking === false) {
        const now = performance.now();
        if (!idleSince) idleSince = now;
        if (now - idleSince >= (started ? 750 : 5000)) {
          finish(!started, !started);
          return;
        }
      }
      timer.current = setTimeout(check, 250);
    }
    u.onstart = () => {
      if (!current()) return;
      started = true;
      idleSince = 0;
      event('completed', format, embedded);
    };
    u.onend = () => finish();
    u.onerror = (e) => finish(true, ['network', 'synthesis-failed', 'audio-busy'].includes(e?.error));
    if (!trial) seek(i);
    audition(trial);
    set('playing');
    timer.current = setTimeout(check, 250);
    try {
      player.speak(u);
    } catch {
      finish(true);
    }
  }
  function play(i: number, trial = false) {
    stop();
    if (!supported || (!chunks[i] && !trial)) return;
    player.resume();
    event('started', trial || sample ? 'sample' : 'browser', embedded);
    say(i, serial.current, trial);
  }
  function toggle() {
    if (state === 'idle' || trialPlaying) return play(index);
    if (state === 'playing') {
      paused.current = true;
      player.pause();
      set('paused');
    } else {
      paused.current = false;
      const run = pending.current;
      if (run) {
        clearTimeout(timer.current);
        pending.current = null;
      }
      set('playing');
      player.resume();
      run?.();
    }
  }
  function move(i: number) {
    if (state === 'playing' && !trialPlaying) play(i);
    else {
      stop();
      seek(i);
    }
  }
  return {
    chunks,
    voices,
    voice,
    voiceId,
    select,
    volume,
    volumeTo,
    gap,
    setGap,
    index,
    state: trialPlaying ? ('idle' as const) : state,
    trialPlaying,
    error,
    supported,
    play,
    move,
    toggle,
    stop,
    reset: () => {
      stop();
      seek(0);
    },
  };
}
