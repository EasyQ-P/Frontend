"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// 화면 위 "<" · "홈으로" 버튼이 실제 뒤로가기를 할지 정하려고, 이 탭의 방문 기록마다 순번(__eqIdx)을 붙이고
// 순번별 경로를 기억한다. pushState는 순번 +1, replaceState는 같은 순번이라 router.replace도 정확히 반영된다.
// Next.js도 내부에서 window.history.pushState · replaceState를 부르므로 둘 다 감싸면 모든 이동이 잡힌다.
// 다른 사이트에서 왔거나 주소창으로 새로 연 문서는 순번 0에서 시작한다(그 앞은 "이전 화면 없음"으로 본다)
const KEY = "easyq.nav";
type Paths = Record<string, string>;

const indexOf = (state: unknown) => {
  const i = (state as { __eqIdx?: unknown } | null)?.__eqIdx;
  return typeof i === "number" ? i : 0;
};

function readPaths(): Paths {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function writePaths(paths: Paths) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(paths));
  } catch {}
}

let installed = false;

function install() {
  if (installed) return;
  installed = true;
  const h = window.history;
  const push = h.pushState;
  const replace = h.replaceState;
  h.pushState = function (data, unused, url) {
    return push.call(h, { ...(data ?? {}), __eqIdx: indexOf(h.state) + 1 }, unused, url);
  };
  h.replaceState = function (data, unused, url) {
    return replace.call(h, { ...(data ?? {}), __eqIdx: indexOf(h.state) }, unused, url);
  };
}

export function NavHistory() {
  const path = usePathname();
  useEffect(() => {
    install();
    const paths = readPaths();
    // 지금 순번의 경로만 덮어쓴다. "바로 전" 판단은 항상 순번 i-1만 보므로 그 위의 오래된 값은 남아 있어도 된다
    paths[indexOf(window.history.state)] = path;
    writePaths(paths);
  }, [path]);
  return null;
}

/** 바로 전 방문 기록이 이 탭에서 지나온 우리 사이트 화면이면 그 경로, 아니면 null */
export function previousPath(): string | null {
  if (typeof window === "undefined") return null;
  const i = indexOf(window.history.state);
  return i > 0 ? (readPaths()[i - 1] ?? null) : null;
}

/** 이전 화면이 이 탭에서 지나온 우리 사이트 화면이면 true */
export function canGoBack() {
  return previousPath() !== null;
}
