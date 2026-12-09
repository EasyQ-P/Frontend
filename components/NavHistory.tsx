"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// 화면 위 "<" 버튼이 실제 뒤로가기를 할지 정하려고, 이 탭에서 앱 안으로 지나온 경로를 기억한다.
// 방금 전 경로로 돌아오면(브라우저 뒤로가기 · router.back) 한 칸 빼고, 아니면 쌓는다. 완벽한 기록은 아니고 "이전 화면이 우리 사이트인가"만 본다
const KEY = "easyq.nav";
const MAX = 50;

function read(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(stack: string[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(stack.slice(-MAX)));
  } catch {}
}

let first = true;

export function NavHistory() {
  const path = usePathname();
  useEffect(() => {
    let stack = read();
    if (first) {
      first = false;
      // 다른 사이트 · 주소창에서 바로 들어왔으면 새로 시작한다 (새로고침은 이전 기록을 이어 쓴다)
      let sameOrigin = false;
      try {
        sameOrigin = !!document.referrer && new URL(document.referrer).origin === location.origin;
      } catch {}
      const reload = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
      if (!sameOrigin && !reload) stack = [];
    }
    if (stack[stack.length - 1] === path) return write(stack);
    if (stack[stack.length - 2] === path) stack.pop();
    else stack.push(path);
    write(stack);
  }, [path]);
  return null;
}

/** 이전 화면이 이 탭에서 지나온 우리 사이트 화면이면 true */
export function canGoBack() {
  return read().length > 1;
}
