"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { logout } from "@/lib/auth";
import { DEMO } from "@/lib/demo";
import { applyServerSession, setAdmin, useDemo } from "@/lib/store";

// 서버 세션이 관리자(ADMIN)인데 회원 화면을 열면 막는다. 회원 로그인 화면이 관리자 계정을 거부하는 정책과 맞춘다(#70).
// 관리자 로그인 뒤 뒤로가기로 회원 화면에 오면 로그아웃된 것처럼 보이지만 세션은 살아 있으므로, 어떤 상태인지 알리고 고르게 한다
const MEMBER_AREAS = ["/home", "/me", "/join", "/lectures", "/archive", "/live"];

export function RoleGuard() {
  const path = usePathname();
  const router = useRouter();
  const { isAdmin, checked } = useDemo();
  const [busy, setBusy] = useState(false);
  if (DEMO || !checked || !isAdmin || !MEMBER_AREAS.some((a) => path === a || path.startsWith(a + "/"))) return null;

  async function signOut() {
    setBusy(true);
    await logout();
    setAdmin(null);
    applyServerSession(null);
    router.replace("/login");
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="role-guard-title">
      <div className="w-full max-w-[420px] rounded-[32px] bg-paper p-6 text-ink">
        <h2 id="role-guard-title" className="text-[22px] font-extrabold tracking-[-0.04em]">
          관리자 계정으로 로그인되어 있어요
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">관리자 계정은 회원 화면(강연 입장 · 질문 · 강연 만들기)을 쓸 수 없어요. 관리자 화면으로 이동하거나, 로그아웃하고 회원으로 로그인해 주세요.</p>
        <div className="mt-6 space-y-2">
          <Button className="w-full" disabled={busy} onClick={() => router.replace("/admin")}>
            관리자 화면으로
          </Button>
          <Button variant="soft" className="w-full" disabled={busy} onClick={signOut}>
            {busy ? "로그아웃하는 중…" : "로그아웃하고 회원으로 로그인"}
          </Button>
        </div>
      </div>
    </div>
  );
}
