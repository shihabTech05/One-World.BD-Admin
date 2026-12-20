export const DEFAULT_SEARCH_DEBOUNCE_MS = 300;

export interface SearchDebounceTimers {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

export interface SearchDebounceControllerOptions {
  initialValue?: string;
  delayMs?: number;
  onChange?: (value: string) => void;
  onLocalValueChange?: (value: string) => void;
  timers?: SearchDebounceTimers;
}

export interface SearchDebounceController {
  getLocalValue: () => string;
  hasPending: () => boolean;
  setCallback: (onChange?: (value: string) => void) => void;
  setDelay: (delayMs?: number) => void;
  handleInput: (nextValue: string) => void;
  clearNow: () => void;
  syncExternalValue: (externalValue?: string) => void;
  cancelPending: () => void;
  dispose: () => void;
}

const defaultTimers: SearchDebounceTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Pure debounced search controller shared by OwDataTable and unit tests.
 * Keeps immediate display responsiveness, cancels stale timers on external
 * resets/clear/unmount, and always invokes the latest onChange callback.
 */
export function createSearchDebounceController(
  options: SearchDebounceControllerOptions = {},
): SearchDebounceController {
  const timers = options.timers ?? defaultTimers;
  let localValue = options.initialValue ?? '';
  let lastExternalValue = options.initialValue;
  let delayMs = options.delayMs ?? DEFAULT_SEARCH_DEBOUNCE_MS;
  let onChange = options.onChange;
  const onLocalValueChange = options.onLocalValueChange;
  let pendingHandle: unknown = null;

  const setLocalValue = (nextValue: string) => {
    localValue = nextValue;
    onLocalValueChange?.(nextValue);
  };

  const cancelPending = () => {
    if (pendingHandle !== null) {
      timers.clearTimeout(pendingHandle);
      pendingHandle = null;
    }
  };

  const handleInput = (nextValue: string) => {
    setLocalValue(nextValue);
    cancelPending();
    if (!onChange) return;
    if (delayMs <= 0) {
      onChange(nextValue);
      return;
    }
    pendingHandle = timers.setTimeout(() => {
      pendingHandle = null;
      onChange?.(nextValue);
    }, delayMs);
  };

  const clearNow = () => {
    cancelPending();
    setLocalValue('');
    onChange?.('');
  };

  const syncExternalValue = (externalValue?: string) => {
    if (Object.is(externalValue, lastExternalValue)) {
      return;
    }
    lastExternalValue = externalValue;
    cancelPending();
    const normalized = externalValue ?? '';
    if (normalized !== localValue) {
      setLocalValue(normalized);
    }
  };

  return {
    getLocalValue: () => localValue,
    hasPending: () => pendingHandle !== null,
    setCallback: (nextCallback) => {
      onChange = nextCallback;
    },
    setDelay: (nextDelayMs) => {
      delayMs = nextDelayMs ?? DEFAULT_SEARCH_DEBOUNCE_MS;
    },
    handleInput,
    clearNow,
    syncExternalValue,
    cancelPending,
    dispose: cancelPending,
  };
}
