"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { restoreSession } from "@/lib/api/auth";
import { DEMO } from "@/lib/demo";
import { applyServerSession, useDemo } from "@/lib/store";

// 로그인한 채로 랜딩 · 로그인 · 회원가입 · 비밀번호 찾기에 오면 다음 화면으로 넘긴다(replace: 이 화면은 방문 기록에 남기지 않는다).
// 관리자 세션이면 회원 화면이 아니라 /admin으로 보낸다(#70). 서버 세션 확인(API-09)이 끝난 뒤에만 판단한다. 게스트 세션은 authed가 false라 그대로 둔다.
// 뒤로가기 · 링크로 앱 안에서 이 화면에 들어오면(처음 열린 게 아니면) 서버 세션을 다시 확인한다. 화면의 로그인 상태가 낡았을 수 있어서다
export function useSignedInRedirect(next = "/home") {
  const router = useRouter();
  const { authed, checked, isAdmin } = useDemo();
  const enteredInApp = useRef(checked);
  useEffect(() => {
    if (DEMO || !enteredInApp.current) return;
    restoreSession().then(applyServerSession, () => {});
  }, []);
  useEffect(() => {
    if (checked && authed) router.replace(isAdmin ? "/admin" : next);
  }, [checked, authed, isAdmin, next, router]);
}

export function SignedInRedirect({ next }: { next?: string }) {
  useSignedInRedirect(next);
  return null;
}
