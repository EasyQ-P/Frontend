"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Logo } from "./Brand";
import { Icon, type IconName } from "./Icon";
import { previousPath } from "./NavHistory";
import { DEMO } from "@/lib/demo";
import { useDemo } from "@/lib/store";

// ── 화면 틀 ───────────────────────────────────────

const screenWidths = { narrow: "md:max-w-md", default: "md:max-w-3xl", wide: "md:max-w-6xl" };

// 반응형: 모바일은 폰 화면 그대로, 데스크톱(md~)은 전체 화면 + 가운데 본문 폭 + 상단 내비게이션.
export function Screen({
  children,
  className = "",
  nav = false,
  dark = false,
  grid = true,
  width = "default",
}: {
  children: React.ReactNode;
  className?: string;
  nav?: boolean;
  dark?: boolean;
  grid?: boolean;
  width?: keyof typeof screenWidths;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div
        className={`relative flex h-dvh w-full max-w-[440px] flex-col overflow-hidden md:max-w-none ${dark ? "bg-ink text-white" : `bg-paper ${grid ? "grid-paper" : ""}`} ${className}`}
      >
        {nav && <TopNav dark={dark} />}
        <div className={`no-scrollbar flex flex-1 flex-col overflow-y-auto ${nav ? "pb-28 md:pb-10" : ""}`}>
          <div className={`mx-auto flex w-full flex-1 flex-col ${screenWidths[width]}`}>{children}</div>
        </div>
        {nav && <BottomNav />}
      </div>
    </div>
  );
}

// 메뉴의 계정 자리: 서버 세션 확인 전(pending)에는 비워 두고, 로그인 전 · 게스트면(out) 프로필 대신 "로그인"
function useAccountState(): "pending" | "in" | "out" {
  const { authed, checked } = useDemo();
  if (DEMO) return "in";
  if (!checked) return "pending";
  return authed ? "in" : "out";
}

// 데스크톱 상단 내비게이션 (모바일에서는 BottomNav)
function TopNav({ dark }: { dark: boolean }) {
  const path = usePathname();
  const { name } = useDemo();
  const account = useAccountState();
  return (
    <header className={`z-30 hidden shrink-0 border-b md:block ${dark ? "border-white/10" : "border-line bg-paper/90 backdrop-blur"}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-6">
        <Link href="/home" aria-label="홈">
          <Logo light={dark} className="text-[22px]" />
        </Link>
        <nav className="flex flex-1 items-center gap-1">
          {navItems.map((item) => {
            const active = path.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                  active ? (dark ? "bg-white text-ink" : "bg-ink text-white") : dark ? "text-white/55 hover:text-white" : "text-ink/50 hover:text-ink"
                }`}
              >
                <Icon name={item.icon} size={17} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        {account === "out" ? (
          <Link href="/login" className={`flex h-10 items-center rounded-full px-4 text-sm font-semibold ${dark ? "bg-white text-ink" : "bg-ink text-white"}`}>
            로그인
          </Link>
        ) : account === "in" ? (
          <Link
            href="/me"
            aria-label="내 정보"
            className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-semibold transition-colors ${
              path.startsWith("/me") ? (dark ? "bg-white text-ink" : "bg-ink text-white") : dark ? "bg-white/10 hover:bg-white/15" : "bg-white hover:bg-white/80"
            }`}
          >
            <Avatar name={name} size={32} className="!ring-0" />
            {name}
          </Link>
        ) : (
          <span className="h-10 w-24" />
        )}
      </div>
    </header>
  );
}

const navItems: { href: string; label: string; icon: IconName }[] = [
  { href: "/home", label: "홈", icon: "home" },
  { href: "/archive", label: "보관함", icon: "box" },
  { href: "/join", label: "입장", icon: "qr" },
  { href: "/lectures", label: "내 강연", icon: "board" },
];

// 시안의 떠 있는 알약 내비게이션 + 프로필 동그라미
export function BottomNav() {
  const path = usePathname();
  const { name } = useDemo();
  const account = useAccountState();
  return (
    <nav className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex md:hidden justify-center gap-2 bg-gradient-to-t from-paper via-paper/80 to-transparent px-4 pb-6 pt-8">
      <ul className="pointer-events-auto flex items-center gap-1 rounded-full bg-white p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.10)]">
        {navItems.map((item) => {
          const active = path.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-label={item.label}
                className={`flex h-12 items-center justify-center rounded-full transition-all ${active ? "w-16 bg-ink text-white" : "w-12 text-ink/45 hover:text-ink"}`}
              >
                <Icon name={item.icon} size={21} />
              </Link>
            </li>
          );
        })}
      </ul>
      {account === "out" ? (
        <Link href="/login" className="pointer-events-auto flex h-[60px] items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.10)]">
          로그인
        </Link>
      ) : (
        <Link
          href="/me"
          aria-label="내 정보"
          className={`pointer-events-auto flex h-[60px] w-[60px] items-center justify-center rounded-full bg-white shadow-[0_8px_24px_rgba(0,0,0,0.10)] ${path.startsWith("/me") ? "ring-2 ring-ink" : ""} ${account === "pending" ? "invisible" : ""}`}
        >
          <Avatar name={name} size={48} className="!ring-0" />
        </Link>
      )}
    </nav>
  );
}

// back: "<"는 바로 전 화면이 아니라 상위 화면(back 주소)으로 간다. 바로 전 화면이 그 상위 화면이면 실제 뒤로가기(router.back),
// 아니면 이 자리를 상위 화면으로 바꿔 끼운다(replace). push로 가면 "<" 뒤 브라우저 뒤로가기가 방금 떠난 화면으로 되돌아온다.
// back={true}의 상위 화면은 처음 화면(/)
export function TopBar({ title, back, right, light = false }: { title?: string; back?: string | true; right?: React.ReactNode; light?: boolean }) {
  const router = useRouter();
  const parent = back === true || !back ? "/" : back;
  const goBack = () => (previousPath() === new URL(parent, "http://x").pathname ? router.back() : router.replace(parent));
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 px-5">
      {back && (
        <button
          onClick={goBack}
          className={`flex h-10 w-10 items-center justify-center rounded-full ${light ? "bg-white/15 text-white" : "bg-sand/80 backdrop-blur hover:bg-sand"}`}
          aria-label="뒤로"
        >
          <Icon name="back" size={19} />
        </button>
      )}
      <h1 className="flex-1 truncate text-[17px] font-bold">{title}</h1>
      {right}
    </header>
  );
}

// 시안의 "Today / Saved / Chats" 같은 큰 제목
export function PageTitle({ children, meta, action, className = "" }: { children: React.ReactNode; meta?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex items-end justify-between gap-3 px-5 pt-8 ${className}`}>
      <h1 className="text-[42px] font-extrabold leading-none tracking-[-0.05em]">{children}</h1>
      <div className="flex items-center gap-2.5 pb-1">
        {meta && <span className="text-sm">{meta}</span>}
        {action}
      </div>
    </div>
  );
}

export function RoundButton({ icon, onClick, href, label, dark = false }: { icon: IconName; onClick?: () => void; href?: string; label: string; dark?: boolean }) {
  const cls = `flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${dark ? "bg-ink text-white hover:bg-ink/85" : "bg-sand hover:bg-[#ddd6ca]"}`;
  if (href)
    return (
      <Link href={href} className={cls} aria-label={label}>
        <Icon name={icon} size={19} />
      </Link>
    );
  return (
    <button onClick={onClick} className={cls} aria-label={label}>
      <Icon name={icon} size={19} />
    </button>
  );
}

// ── 기본 요소 ─────────────────────────────────────

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "accent" | "soft" | "white" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: IconName;
  href?: string;
};

const variants = {
  primary: "bg-ink text-white hover:bg-ink/85",
  accent: "bg-coral text-ink hover:brightness-95",
  soft: "bg-sand text-ink hover:bg-[#ddd6ca]",
  white: "bg-white text-ink hover:bg-white/85",
  ghost: "bg-transparent text-ink ring-1 ring-inset ring-ink/15 hover:bg-ink/5",
  danger: "bg-[#e5484d] text-white hover:bg-[#cf3f44]",
};
const sizes = { sm: "h-9 px-4 text-sm", md: "h-12 px-5 text-[15px]", lg: "h-14 px-6 text-base" };

export function Button({ variant = "primary", size = "md", icon, href, className = "", children, ...rest }: ButtonProps) {
  const cls = `inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-all active:scale-[0.98] disabled:pointer-events-none disabled:opacity-35 ${variants[variant]} ${sizes[size]} ${className}`;
  const inner = (
    <>
      {icon && <Icon name={icon} size={size === "sm" ? 16 : 18} />}
      {children}
    </>
  );
  if (href && !rest.disabled)
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  return (
    <button className={cls} {...rest}>
      {inner}
    </button>
  );
}

export function Pill({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>{children}</span>;
}

export function StatusPill({ status, onColor = false }: { status: "ready" | "live" | "ended"; onColor?: boolean }) {
  const base = onColor ? "bg-ink/10" : "bg-white";
  if (status === "live")
    return (
      <Pill className={base}>
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-coral" />
        진행 중
      </Pill>
    );
  if (status === "ready")
    return (
      <Pill className={base}>
        <span className="h-1.5 w-1.5 rounded-full bg-honey" />
        준비
      </Pill>
    );
  return (
    <Pill className={`${base} text-ink/60`}>
      <span className="h-1.5 w-1.5 rounded-full bg-ink/30" />
      종료
    </Pill>
  );
}

export function Card({ children, className = "", ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`rounded-[24px] bg-white p-4 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-end justify-between">
      <h2 className="text-[19px] font-bold tracking-[-0.03em]">{children}</h2>
      {action}
    </div>
  );
}

export function Progress({ value, className = "", color = "bg-ink" }: { value: number; className?: string; color?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-ink/8 ${className}`}>
      <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, className = "" }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={`no-scrollbar flex gap-1.5 overflow-x-auto ${className}`} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition-all ${
            value === t.value ? "bg-ink text-white" : "bg-white text-ink/55 hover:text-ink"
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className={`text-xs ${value === t.value ? "text-white/60" : "text-ink/35"}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-ink/70">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-xs text-[#e5484d]">{error}</span> : hint ? <span className="mt-1.5 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputCls =
  "w-full rounded-2xl bg-white px-4 py-3.5 text-[15px] outline-none ring-1 ring-inset ring-line transition-shadow placeholder:text-ink/30 focus:ring-2 focus:ring-ink";

// 팝업이 열린 채 뒤로가기를 누르면 페이지를 떠나지 않고 팝업만 닫는다(모바일 습관).
// 열 때 같은 주소의 기록을 하나 쌓고, 뒤로가기(popstate)가 오면 닫는다. 버튼 · 바깥 클릭으로 닫으면 쌓아 둔 기록을 뺀다.
// 팝업째 화면이 사라지는 경우(다른 화면으로 이동)는 건드리지 않는다. 이동과 history.back()이 겹치지 않게 하려는 것
export function useBackToClose(open: boolean, onClose: () => void) {
  const entry = useRef<string | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (open && !entry.current) {
      const id = Math.random().toString(36).slice(2);
      entry.current = id;
      window.history.pushState({ ...window.history.state, __easyqModal: id }, "");
    } else if (!open && entry.current) {
      const id = entry.current;
      entry.current = null;
      // 한 팝업을 닫으며 바로 다른 팝업을 열면(재인증 → 탈퇴) 새 팝업이 이미 기록을 쌓았으므로 빼지 않는다
      setTimeout(() => window.history.state?.__easyqModal === id && window.history.back(), 0);
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      if (!entry.current) return;
      entry.current = null;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);
}

export function Modal({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string }) {
  useBackToClose(open, onClose);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div className="w-full max-w-[420px] animate-pop rounded-t-[32px] bg-paper p-6 text-ink sm:rounded-[32px]" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        {title && (
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-[22px] font-extrabold tracking-[-0.04em]">{title}</h3>
            <RoundButton icon="x" label="닫기" onClick={onClose} />
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

// 큰 팝업(시트): 페이지 이동 없이 화면 위에 띄운다. 모바일은 거의 전체 화면 아래 시트, 데스크톱은 가운데 넓은 패널.
// 안쪽은 스크롤되고 아래 버튼은 고정된다. Modal처럼 Esc · 바깥 클릭 · 뒤로가기로 닫힌다
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  useBackToClose(open, onClose);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        className="flex max-h-[94dvh] w-full max-w-[680px] animate-pop flex-col overflow-hidden rounded-t-[32px] bg-paper text-ink sm:max-h-[88dvh] sm:rounded-[32px]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal
        aria-label={title}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 px-6 pb-3 pt-6">
          <h3 className="text-[22px] font-extrabold tracking-[-0.04em]">{title}</h3>
          <RoundButton icon="x" label="닫기" onClick={onClose} />
        </div>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-6 pb-4">{children}</div>
        {footer && <div className="shrink-0 border-t border-line bg-paper px-6 pb-6 pt-4">{footer}</div>}
      </div>
    </div>
  );
}

// ── 토스트 ────────────────────────────────────────

export function useToast() {
  const [msg, setMsg] = useState<{ text: string; tone: "ink" | "coral" | "mint"; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, tone: "ink" | "coral" | "mint" = "ink") => {
    if (timer.current) clearTimeout(timer.current);
    setMsg({ text, tone, key: Date.now() });
    timer.current = setTimeout(() => setMsg(null), 2600);
  }, []);
  const node = msg ? (
    <div className="pointer-events-none fixed inset-x-0 top-6 z-[60] flex justify-center px-4">
      <div key={msg.key} className="flex animate-pop items-center gap-2 rounded-full bg-ink py-3 pl-4 pr-5 text-[15px] font-medium text-white shadow-lg">
        <span className={`h-2 w-2 rounded-full ${msg.tone === "coral" ? "bg-coral" : msg.tone === "mint" ? "bg-mint" : "bg-white/50"}`} />
        {msg.text}
      </div>
    </div>
  ) : null;
  return { show, node };
}

// emoji는 이모지 없는 버전에서 쓰지 않는다 (호출부 호환용으로 남김)
export function Empty({ title, desc, children }: { title: string; desc?: string; emoji?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <p className="text-lg font-bold">{title}</p>
      {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}
