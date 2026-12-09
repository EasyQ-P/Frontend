"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Logo, Sticker } from "@/components/Brand";
import { Button, Field, Screen, inputCls } from "@/components/ui";
import { adminAccount } from "@/lib/admin";
import { login, type LoginField } from "@/lib/auth";
import { DEMO } from "@/lib/demo";
import { restoreSession } from "@/lib/api/auth";
import { applyServerSession, restoreAdmin, setAdmin, useDemo } from "@/lib/store";

// useSearchParams는 Suspense 안에서만 쓸 수 있다
export default function AdminLoginPage() {
  return (
    <Suspense>
      <AdminLogin />
    </Suspense>
  );
}

function AdminLogin() {
  const router = useRouter();
  // 로그인 뒤 돌아갈 관리자 화면. 관리자 주소만 받는다
  const nextParam = useSearchParams().get("next");
  const next = nextParam?.startsWith("/admin") && !nextParam.startsWith("/admin/login") ? nextParam : "/admin";
  const { admin } = useDemo();
  // 이미 로그인한 관리자면 폼 없이 관리자 화면으로 (replace: 로그인 화면을 기록에 남기지 않는다).
  // 실제 API는 뒤로가기로 열려도 서버 세션(API-09)을 확인한다. 브라우저에 남은 관리자 표시만 믿으면 서버 세션과 어긋나
  // 로그아웃된 것처럼 보이는데 세션이 살아 있는 일이 생긴다(#70). 관리자가 아니거나 세션이 없으면 남은 표시를 지우고 폼을 보인다
  useEffect(() => {
    if (DEMO) {
      if (admin || restoreAdmin()) router.replace(next);
      return;
    }
    let stopped = false;
    restoreSession().then(
      (user) => {
        if (stopped) return;
        applyServerSession(user);
        if (user?.role === "ADMIN") {
          setAdmin(user.email);
          router.replace(next);
        } else if (admin) setAdmin(null);
      },
      () => {},
    );
    return () => {
      stopped = true;
    };
    // 처음 한 번만 확인한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, router]);
  // 데모 모드에서는 시연용 관리자 계정을 미리 채운다
  const [email, setEmail] = useState(DEMO ? adminAccount.email : "");
  const [pw, setPw] = useState("");
  const [error, setError] = useState<{ field: LoginField; message: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    const res = await login(email, pw, "admin").catch(() => ({ ok: false as const, field: "form" as const, message: "잠시 후 다시 시도해 주세요." }));
    setLoading(false);
    if (!res.ok) return setError(res);
    setError(null);
    setAdmin(res.email);
    router.replace(next);
  }

  return (
    <Screen width="narrow">
      <form onSubmit={submit} className="flex flex-1 flex-col px-6">
        <div className="flex items-center gap-2 pt-10">
          <Logo className="text-[22px]" />
          <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-white">ADMIN</span>
          <Link href="/" className="ml-auto flex items-center gap-1 rounded-full bg-sand px-3.5 py-2 text-sm font-semibold">
            <Icon name="back" size={15} />
            서비스로 돌아가기
          </Link>
        </div>
        <div className="pt-10">
          <Sticker size={44} rotate={-10}>
            🛡️
          </Sticker>
          <h1 className="mt-4 text-[40px] font-extrabold leading-[1.05] tracking-[-0.05em]">
            관리자
            <br />
            로그인
          </h1>
          <p className="mt-3 text-[15px] text-muted">운영자 전용 계정만 들어올 수 있어요. 일반 회원가입으로는 만들 수 없어요.</p>
        </div>

        <div className="mt-8 space-y-4">
          <Field label="관리자 이메일" error={error?.field === "email" ? error.message : undefined}>
            <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@easyq.kr" />
          </Field>
          <Field label="비밀번호" error={error?.field === "pw" ? error.message : undefined}>
            <input className={inputCls} type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="비밀번호" autoFocus />
          </Field>
        </div>
        {error?.field === "form" && (
          <p role="alert" className="mt-4 rounded-2xl bg-coral/15 p-3.5 text-sm text-coral-ink">
            {error.message}
          </p>
        )}

        <div className="mt-auto pb-10 pt-8">
          <Button size="lg" className="w-full" type="submit" icon="shield" disabled={loading}>
            {loading ? "확인 중…" : "관리자 화면으로"}
          </Button>
        </div>
      </form>
    </Screen>
  );
}
