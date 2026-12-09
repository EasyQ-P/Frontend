"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useDemo } from "@/lib/store";

// 로그인한 채로 랜딩 · 로그인 · 회원가입 · 비밀번호 찾기에 오면 다음 화면으로 넘긴다(replace: 이 화면은 방문 기록에 남기지 않는다).
// 서버 세션 확인(API-09)이 끝난 뒤에만 판단한다. 게스트 세션은 authed가 false라 그대로 둔다
export function useSignedInRedirect(next = "/home") {
  const router = useRouter();
  const { authed, checked } = useDemo();
  useEffect(() => {
    if (checked && authed) router.replace(next);
  }, [checked, authed, next, router]);
}

export function SignedInRedirect({ next }: { next?: string }) {
  useSignedInRedirect(next);
  return null;
}
