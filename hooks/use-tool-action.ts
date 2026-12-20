'use client';
import { useEffect } from 'react';
import { track } from '@/lib/analytics';
import { getToolById } from '@/lib/registry';

export function action(label: string, stage: 'started' | 'completed' | 'failed') {
  track('tool_' + stage, { label, category: getToolById(label)?.category });
}

// Group a burst of keystrokes into a single action. Never send input to analytics.
export function useToolAction(id: string, input: string, failed: boolean, option = '') {
  useEffect(() => {
    if (!input.trim()) return;
    const timer = setTimeout(() => {
      action(id, 'started');
      action(id, failed ? 'failed' : 'completed');
    }, 650);
    return () => clearTimeout(timer);
  }, [id, input, failed, option]);
}
