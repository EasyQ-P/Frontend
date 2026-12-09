"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

// 화면 안의 탭 · 단계를 주소 쿼리(?tab=ended)에 남긴다. 새로고침 · 뒤로가기로 돌아와도 고른 탭이 유지된다.
// 탭 전환은 replaceState라 방문 기록이 쌓이지 않는다. 기본값이면 쿼리를 지운다.
// useSearchParams는 Suspense가 필요해서 window.location.search를 직접 구독한다(서버 렌더에서는 null)
const subscribe = (l: () => void) => {
  window.addEventListener("popstate", l);
  return () => window.removeEventListener("popstate", l);
};

export function useQueryTab<T extends string>(key: string, values: readonly T[], fallback: T): [T, (v: T) => void, boolean] {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => null,
  );
  const [picked, setPicked] = useState<T | null>(null);
  const q = search === null ? null : new URLSearchParams(search).get(key);
  const fromUrl = q && (values as readonly string[]).includes(q) ? (q as T) : null;

  const set = useCallback(
    (next: T) => {
      setPicked(next);
      const url = new URL(window.location.href);
      if (next === fallback) url.searchParams.delete(key);
      else url.searchParams.set(key, next);
      window.history.replaceState(null, "", url);
    },
    [key, fallback],
  );

  // 세 번째 값: 주소를 읽었는지. 기본 탭을 데이터로 고르는 화면이 주소의 탭을 덮어쓰지 않게 한다
  return [picked ?? fromUrl ?? fallback, set, search !== null];
}

/** 주소에 이 탭 값이 들어 있는지 (기본 탭을 자동으로 고를지 판단) */
export function hasQuery(key: string) {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has(key);
}
