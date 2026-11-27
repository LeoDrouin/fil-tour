import { useCallback, useEffect, useRef, useState } from 'react';
import { callAI } from '@/services/ai/client';
import type { AIError, AIOutputs, AITask, RequestFor } from '@/services/ai/schemas';
import { haptics } from '@/services/haptics';

export type TaskStatus = 'idle' | 'loading' | 'success' | 'error';

export interface AITaskState<T extends AITask> {
  status: TaskStatus;
  data: AIOutputs[T] | null;
  error: AIError | null;
  run: (req: RequestFor<T>) => Promise<AIOutputs[T] | null>;
  retry: () => void;
  cancel: () => void;
  reset: () => void;
}

/**
 * One AI request lifecycle: loading, success, error, retry, cancel.
 * The previous result stays visible while a new one loads (no blank states).
 */
export function useAITask<T extends AITask>(_task: T): AITaskState<T> {
  const [status, setStatus] = useState<TaskStatus>('idle');
  const [data, setData] = useState<AIOutputs[T] | null>(null);
  const [error, setError] = useState<AIError | null>(null);
  const lastReq = useRef<RequestFor<T> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  const run = useCallback(async (req: RequestFor<T>) => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    lastReq.current = req;
    setStatus('loading');
    setError(null);
    const result = await callAI(req, { signal: c.signal });
    if (!mounted.current || c.signal.aborted) return null;
    if (result.ok) {
      setData(result.data);
      setStatus('success');
      haptics.success();
      return result.data;
    }
    setError(result.error);
    setStatus('error');
    haptics.error();
    return null;
  }, []);

  const retry = useCallback(() => {
    if (lastReq.current) void run(lastReq.current);
  }, [run]);

  const cancel = useCallback(() => {
    controller.current?.abort();
    setStatus((s) => (s === 'loading' ? (data ? 'success' : 'idle') : s));
  }, [data]);

  const reset = useCallback(() => {
    controller.current?.abort();
    setStatus('idle');
    setData(null);
    setError(null);
  }, []);

  return { status, data, error, run, retry, cancel, reset };
}
