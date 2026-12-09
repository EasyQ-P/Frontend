"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { getJoinPreview } from "@/lib/api/join";
import { listJoinedLectures } from "@/lib/api/lectures";
import { DEMO } from "@/lib/demo";
import { clearKeptJoinFlash, hasKeptJoinFlash, joinedCodes } from "@/lib/join";
import { useDemo } from "@/lib/store";

// 참여 중인 강연으로 다시 들어가는 카드.
// - 회원: 참여 목록(API-14 joined)의 시작 전 · 진행 중 강연과 그 입장 코드(Backend#9)로 만든다. 기기 · 브라우저와 관계없이 같다.
//   참여 목록에는 나간 강연(API-66)도 남는다. 내 참가 상태(my_participation_status)가 오면 ACTIVE만 쓰고(입장 확인 없이 목록 한 번),
//   아직 안 오는 백엔드면 입장 확인(API-18)의 already_joined로 한 번 더 거른다
// - 게스트: 계정이 없어 이 브라우저의 입장 기록(easyq.joined) 최근 몇 개를 입장 확인(API-18)으로 다시 본다
const GUEST_MAX = 3;

type Item = { code: string; title: string; host: string; live: boolean };

export function OngoingJoined({ className = "" }: { className?: string }) {
  const { authed, checked } = useDemo();
  const [items, setItems] = useState<Item[]>([]);
  // 질문 화면에서 "홈으로"를 누르고 왔을 때만 보이는 안내
  const [kept, setKept] = useState(false);

  useEffect(() => {
    if (DEMO || !checked) return;
    let stopped = false;
    const flash = hasKeptJoinFlash();
    // 입장 확인으로 아직 참여 중인 강연만 남긴다 (나갔거나 끝났거나 코드가 바뀌었으면 빠진다)
    const stillIn = (codes: string[]) =>
      Promise.all(
        codes.map((code) =>
          getJoinPreview(code).then(
            (p): Item | null => (p.already_joined ? { code, title: p.title, host: p.host_display_name, live: p.status === "LIVE" } : null),
            () => null,
          ),
        ),
      ).then((list) => list.filter((x): x is Item => x !== null));
    const load: Promise<Item[]> = authed
      ? listJoinedLectures().then(
          (r) => {
            const open = r.items.filter((s) => (s.status === "LIVE" || s.status === "DRAFT") && s.join_code);
            const known = open.filter((s) => s.my_participation_status !== undefined);
            if (known.length === open.length)
              return open.filter((s) => s.my_participation_status === "ACTIVE").map((s): Item => ({ code: s.join_code!.toUpperCase(), title: s.title, host: s.host_display_name, live: s.status === "LIVE" }));
            return stillIn(open.map((s) => s.join_code!.toUpperCase()));
          },
          () => [],
        )
      : stillIn(
          joinedCodes()
            .filter(({ session }) => session.guest)
            .slice(0, GUEST_MAX)
            .map(({ code }) => code),
        );
    load.then((list) => {
      if (stopped) return;
      // 진행 중인 강연을 먼저
      setItems([...list].sort((a, b) => Number(b.live) - Number(a.live)));
      setKept(flash);
      clearKeptJoinFlash();
    });
    return () => {
      stopped = true;
    };
  }, [authed, checked]);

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
