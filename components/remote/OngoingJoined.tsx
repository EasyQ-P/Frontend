"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { getJoinPreview } from "@/lib/api/join";
import { DEMO } from "@/lib/demo";
import { clearKeptJoinFlash, hasKeptJoinFlash, joinedCodes } from "@/lib/join";

// 참여 중인 강연으로 다시 들어가는 카드 (회원 · 게스트 같음).
// 참여 목록 API(API-14 joined)에는 입장 코드가 없어서, 이 기기에 남긴 입장 기록(easyq.joined)의 최근 코드를
// 입장 확인(API-18)으로 다시 보고, 이미 입장했고 아직 끝나지 않은 강연만 보여 준다. 끝난 강연은 확인에서 오류로 빠진다
const RECENT_MS = 12 * 60 * 60 * 1000;
const MAX = 3;

type Item = { code: string; title: string; host: string; live: boolean };

export function OngoingJoined({ className = "" }: { className?: string }) {
  const [items, setItems] = useState<Item[]>([]);
  // 질문 화면에서 "홈으로"를 누르고 왔을 때만 보이는 안내
  const [kept, setKept] = useState(false);

  useEffect(() => {
    if (DEMO) return;
    let stopped = false;
    const flash = hasKeptJoinFlash();
    const recent = joinedCodes()
      .filter(({ session }) => session.at && Date.now() - session.at < RECENT_MS)
      .slice(0, MAX);
    Promise.all(
      recent.map(({ code }) =>
        getJoinPreview(code).then(
          (p): Item | null => (p.already_joined ? { code, title: p.title, host: p.host_display_name, live: p.status === "LIVE" } : null),
          () => null,
        ),
      ),
    ).then((list) => {
      if (stopped) return;
      setItems(list.filter((x): x is Item => x !== null));
      setKept(flash);
      clearKeptJoinFlash();
    });
    return () => {
      stopped = true;
    };
  }, []);

  if (items.length === 0) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {kept && (
        <p role="status" className="flex items-start gap-1.5 rounded-2xl bg-honey/30 px-3.5 py-3 text-sm leading-relaxed">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          강연 참여는 유지돼요. 아래 카드에서 언제든 다시 들어올 수 있어요.
        </p>
      )}
      {items.map((l) => (
        <Link key={l.code} href={`/live/${l.code}`} className="flex items-center gap-3 rounded-[24px] bg-ink p-4 text-white transition-transform hover:-translate-y-0.5">
          <span className={`h-2 w-2 shrink-0 rounded-full ${l.live ? "animate-pulse bg-coral" : "bg-white/40"}`} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-white/55">{l.live ? "참여 중인 강연 · LIVE" : "참여한 강연 · 시작 전"}</span>
            <span className="block truncate text-[16px] font-bold">{l.title}</span>
            <span className="block truncate text-xs text-white/55">{l.host}</span>
          </span>
          <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink">다시 들어가기</span>
          <Icon name="right" size={16} className="shrink-0 text-white/50" />
        </Link>
      ))}
    </div>
  );
}
