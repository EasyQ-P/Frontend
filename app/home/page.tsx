"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar, Logo, Sticker } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { Button, RoundButton, Screen, inputCls } from "@/components/ui";
import { needsMemberLogin } from "@/lib/api/client";
import { listHostedLectures, listJoinedLectures } from "@/lib/api/lectures";
import { DEMO } from "@/lib/demo";
import { sessionToLecture } from "@/lib/lectures";
import { archive, lectures, statusOf, tones, type Tone } from "@/lib/mock";
import { useDemo } from "@/lib/store";
import { OngoingJoined } from "@/components/remote/OngoingJoined";


// 화면에 필요한 값만 모은 모양. 데모(목업)와 실제 API가 같은 화면을 쓴다
type RecentItem = { id: string; href: string | null; speaker: string; title: string; detail: React.ReactNode; emoji: string };
type OpenLecture = { id: string; title: string; date: string; time: string; status: "ready" | "live"; tone: Tone };
type HomeData = {
  archiveCount: number;
  recent: RecentItem[];
  open: OpenLecture[];
  myLectureCount: number;
};

export default function HomePage() {
  return DEMO ? <DemoHome /> : <RemoteHome />;
}

// ── 데모: 목업 강연 · 보관함 ──
function DemoHome() {
  const { deletedArchives, deletedLectures, endedLectures, startedLectures } = useDemo();
  // 내가 연 강연 (다른 사람이 연 강연은 host가 있다)
  const myLectures = lectures.filter((l) => !l.host && !deletedLectures.includes(l.id)).map((l) => ({ ...l, status: statusOf(l, endedLectures, startedLectures) }));
  // 보관함 화면과 같은 목록에서 센다. 홈에는 최근 3개만 보여준다
  const myArchive = archive.filter((a) => !deletedArchives.includes(a.id));
  const data: HomeData = {
    archiveCount: myArchive.length,
    recent: myArchive.slice(0, 3).map((a) => {
      const q = a.myQuestions[0];
      return {
        id: a.id,
        href: `/archive/${a.id}`,
        speaker: a.speaker,
        title: a.title.split("·")[1]?.trim() ?? a.title,
        detail: q && (
          <>
            에서 <span className="text-ink">‘{q.text}’</span> 질문을 남겼어요
          </>
        ),
        emoji: a.emoji,
      };
    }),
    open: myLectures.filter((l): l is typeof l & { status: "ready" | "live" } => l.status !== "ended"),
    myLectureCount: myLectures.length,
  };
  return <HomeView data={data} />;
}

// ── 실제 API: 내 강연(API-14 hosted) · 보관함(API-14 joined) ──
function RemoteHome() {
  const router = useRouter();
  const [data, setData] = useState<HomeData | null>(null);

  useEffect(() => {
    let stopped = false;
    (async () => {
      try {
        const [hosted, joined] = await Promise.all([listHostedLectures(), listJoinedLectures()]);
        const open = hosted.items.filter((s) => s.status === "DRAFT" || s.status === "LIVE");
        if (stopped) return;
        setData({
          archiveCount: joined.total_count,
          recent: joined.items.slice(0, 3).map((s) => {
            const l = sessionToLecture(s);
            return {
              id: s.session_id,
              // 끝난 강연은 보관함 상세로, 진행 중 · 시작 전은 참여 목록이 주는 입장 코드(Backend#9)로 질문 화면으로
              href: s.status === "ENDED" ? `/archive/${s.session_id}` : s.join_code ? `/live/${s.join_code.toUpperCase()}` : null,
              speaker: s.host_display_name,
              title: s.title,
              detail: s.my_question_count > 0 ? <>에서 질문 {s.my_question_count}개를 남겼어요</> : <>에 참여했어요</>,
              emoji: l.emoji,
            };
          }),
          open: open.map((s) => {
            const l = sessionToLecture(s);
            return { id: l.id, title: l.title, date: l.date, time: l.time, status: l.status === "live" ? "live" : "ready", tone: l.tone };
          }),
          myLectureCount: hosted.total_count,
        });
      } catch (e) {
        if (stopped) return;
        // 로그인 전(401) · 게스트 세션(403)이면 회원 로그인으로
        if (needsMemberLogin(e)) return router.replace(`/login?next=${encodeURIComponent("/home")}`);
        // 불러오지 못하면 빈 홈을 보여준다 (목록은 빈 상태 안내)
        setData({ archiveCount: 0, recent: [], open: [], myLectureCount: 0 });
      }
    })();
    return () => {
      stopped = true;
    };
  }, [router]);

  return <HomeView data={data} />;
}

// ── 화면 ──
function HomeView({ data }: { data: HomeData | null }) {
  return (
    <Screen nav dark width="wide">
      {/* 흰 시트 하나만 가운데에: 모바일은 아래까지 이어진 시트, 태블릿 · 데스크톱은 가운데 큰 카드 */}
      <div className="flex flex-1 flex-col md:justify-center md:px-6">
        {/* 모바일 위쪽 검은 영역: 로고만. 데스크톱은 상단 메뉴에 로고가 있다 */}
        <section className="px-6 pb-7 pt-10 md:hidden">
          <Logo light className="text-[26px]" />
        </section>

        {/* 아래 흰 시트. 모바일 · 태블릿에서는 화면 아래 여백(하단 메뉴 자리)까지 덮어 검은 바탕이 보이지 않게 한다 */}
        <section className="-mb-28 mt-4 w-full flex-1 rounded-t-[34px] bg-paper px-5 pb-34 pt-6 text-ink md:mx-auto md:my-8 md:max-w-[760px] md:flex-none md:rounded-[34px] md:px-10 md:pb-10 md:pt-10">
          <OngoingJoined className="mb-3" />
          <QrHero />

          <div className="mb-1 mt-7 flex items-center justify-between">
            <h2 className="text-[17px] font-bold md:text-xl">보관함에서:</h2>
            <Link href="/archive" className="flex items-center gap-1.5 text-sm">
              전체 {data?.archiveCount ?? 0}개 강연 <Icon name="right" size={15} />
            </Link>
          </div>
          {data && data.recent.length === 0 && (
            <p className="rounded-[22px] bg-white p-4 text-sm leading-relaxed text-muted">
              아직 참여한 강연이 없어요. QR로 강연에 들어가면 질문과 요약 노트가 여기 모여요.
            </p>
          )}
          <ul className="divide-y divide-line">
            {data?.recent.map((a) => {
              const body = (
                <>
                  <Avatar name={a.speaker} size={46} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold md:text-base">{a.speaker} 강연:</p>
                    <p className="line-clamp-2 text-sm leading-snug text-muted md:text-[15px]">
                      … {a.title}
                      {a.detail && <> {a.detail}</>}
                    </p>
                  </div>
                  <Sticker size={34} rotate={8}>
                    {a.emoji}
                  </Sticker>
                </>
              );
              return (
                <li key={a.id}>
                  {a.href ? (
                    <Link href={a.href} className="flex items-center gap-3 py-4">
                      {body}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 py-4">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mb-3 mt-6 flex items-center justify-between">
            <h2 className="text-[17px] font-bold md:text-xl">내 강연:</h2>
            <RoundButton href="/lectures/new" icon="plus" label="새 강연" />
          </div>
          <div className="space-y-2">
            {data && data.open.length === 0 && (
              <Link href="/lectures/new" className="block rounded-[22px] bg-white p-4 text-sm leading-relaxed text-muted">
                {data.myLectureCount === 0 ? "아직 만든 강연이 없어요." : "진행 중이거나 예정된 강연이 없어요."}{" "}
                <span className="font-semibold text-ink underline underline-offset-4">새 강연 만들기</span>
              </Link>
            )}
            {data?.open.map((l) => (
              <Link
                key={l.id}
                href={l.status === "live" ? `/lectures/${l.id}/live` : `/lectures/${l.id}`}
                className="flex items-center gap-3 rounded-[22px] p-4"
                style={{ backgroundColor: tones[l.tone].hex }}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{l.title}</p>
                  <p className="text-xs text-ink/60">
                    {l.date} {l.time}
                  </p>
                </div>
                <span className="rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white">{l.status === "live" ? "대시보드" : "준비하기"}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </Screen>
  );
}

// 대표 카드. 홈에서 바로 입장 코드를 입력해 들어간다
function QrHero() {
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <div className="rounded-[28px] bg-coral p-6 md:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[28px] font-extrabold leading-[1.1] tracking-[-0.05em] md:text-[34px]">
            QR 찍고
            <br />
            질문하러 가기
          </p>
          <p className="mt-2 text-sm text-ink/60 md:text-base">또는 입장 코드 5자리를 바로 입력해요</p>
        </div>
        <Link href="/join" aria-label="QR 스캔하러 가기" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-transform hover:-translate-y-0.5 md:h-16 md:w-16">
          <Icon name="qr" size={26} />
        </Link>
      </div>
      <form
        className="mt-6 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 5) router.push(`/join?code=${code}`);
        }}
      >
        <input
          className={`${inputCls} min-w-0 flex-1 text-center text-xl font-extrabold uppercase tracking-[0.4em]`}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\s/g, "").toUpperCase().slice(0, 5))}
          placeholder="QX7K2"
          aria-label="입장 코드"
          autoComplete="off"
        />
        <Button size="lg" type="submit" disabled={code.length < 5} className="shrink-0">
          입장
        </Button>
      </form>
    </div>
  );
}
