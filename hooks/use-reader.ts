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
  const next = useRef<number | null>(null);
  const paused = useRef(false);
  useEffect(() => {
    if (!player) return;
    const refresh = () => list(player.getVoices());
    refresh();
    player.addEventListener('voiceschanged', refresh);
    const cancel = () => {
      serial.current++;
      clearTimeout(timer.current);
      player.cancel();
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
    player?.cancel();
    paused.current = false;
    next.current = null;
    set('idle');
    warn(false);
  }
  function say(i: number, token: number, trial = false) {
    if (serial.current !== token) return;
    next.current = null;
    const s = settings.current;
    const u = new SpeechSynthesisUtterance(
      trial ? (language === 'zh-CN' ? '欢迎使用朗读助手。' : 'Welcome to Bayaba Reader.') : chunks[i],
    );
    u.lang = s.voice?.lang || language;
    if (s.voice) u.voice = s.voice;
    u.rate = s.rate;
    u.volume = s.volume;
    const format = trial || sample ? 'sample' : 'browser';
    u.onstart = () => {
      if (serial.current === token) event('completed', format, embedded);
    };
    u.onerror = () => {
      if (serial.current === token) {
        set('idle');
        warn(true);
        event('failed', format, embedded);
      }
    };
    u.onend = () => {
      if (serial.current !== token) return;
      if (trial || i + 1 >= chunks.length) {
        set('idle');
        if (!trial) seek(0);
        return;
      }
      next.current = i + 1;
      timer.current = setTimeout(() => {
        if (!paused.current && serial.current === token) say(i + 1, token);
      }, settings.current.gap);
    };
    if (!trial) seek(i);
    set('playing');
    player.speak(u);
  }
  function play(i: number, trial = false) {
    stop();
    if (!supported || (!chunks[i] && !trial)) return;
    player.resume();
    event('started', trial || sample ? 'sample' : 'browser', embedded);
    say(i, serial.current, trial);
  }
  function toggle() {
    if (state === 'idle') return play(index);
    if (state === 'playing') {
      paused.current = true;
      player.pause();
      set('paused');
    } else {
      paused.current = false;
      player.resume();
      set('playing');
      if (next.current !== null) {
        clearTimeout(timer.current);
        say(next.current, serial.current);
      }
    }
  }
  function move(i: number) {
    if (state === 'playing') play(i);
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
    state,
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
