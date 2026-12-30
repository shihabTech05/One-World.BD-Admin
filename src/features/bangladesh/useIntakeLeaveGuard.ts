import { useCallback, useEffect, useRef } from 'react';

/** Protect local intake edits on queue links, browser navigation and page unload. */
export function useIntakeLeaveGuard(hasChanges: boolean, message: string) {
  const restoring = useRef(false);
  const currentIndex = useRef<number | undefined>(window.history.state?.idx);
  const currentEntry = useRef({url:window.location.href, state:window.history.state});
  const allowLeaving = useCallback(() => !hasChanges || window.confirm(message), [hasChanges, message]);

  useEffect(() => {
    if (!hasChanges) return;
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onPop = (event: PopStateEvent) => {
      const nextIndex: number | undefined = window.history.state?.idx;
      if (restoring.current) {
        restoring.current = false;
        event.stopImmediatePropagation();
        return;
      }
      if (!allowLeaving()) {
        event.stopImmediatePropagation();
        if (typeof currentIndex.current === 'number' && typeof nextIndex === 'number' && nextIndex !== currentIndex.current) {
          restoring.current = true;
          window.history.go(currentIndex.current - nextIndex);
        } else {
          window.history.pushState(currentEntry.current.state, '', currentEntry.current.url);
        }
        return;
      }
      currentIndex.current = nextIndex;
      currentEntry.current = {url:window.location.href, state:window.history.state};
    };
    const onLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || link.target && link.target !== '_self' || link.hasAttribute('download') ||
          link.href === window.location.href || link.origin !== window.location.origin) return;
      if (!allowLeaving()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('popstate', onPop, true);
    document.addEventListener('click', onLink, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('popstate', onPop, true);
      document.removeEventListener('click', onLink, true);
    };
  }, [hasChanges, allowLeaving]);

  useEffect(() => {
    if (!restoring.current) {
      currentIndex.current = window.history.state?.idx;
      currentEntry.current = {url:window.location.href, state:window.history.state};
    }
  });
  return allowLeaving;
}
