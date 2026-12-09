"use client";

// 강연 준비 화면 (실제 API). 데모 모드는 app/lectures/[id]/page.tsx의 목업 화면을 쓴다.
// API-15 강연 · API-22 교안 상태 · API-21 업로드 · API-23 재시도 · API-24 교안 삭제 · API-25 용어 사전 · API-17 QR 재발급 ·
// API-20 STT 동의 · API-16 시작 · API-40 강연 삭제
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Bubble, Sticker } from "@/components/Brand";
import { JoinQr } from "@/components/JoinQr";
import { Icon } from "@/components/Icon";
import { SttConsentModal } from "@/components/lecture";
import { DocumentList, Step, TermsPanel, baseTermsKey, useDocuments, useTerms } from "@/components/remote/LectureDocs";
import { QrModal } from "@/components/QrModal";
import { Button, Empty, Modal, Screen, StatusPill, TopBar, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { getLecture, listDocuments, reissueJoinLink, setLectureConsent, updateLecture, type Session, type SessionDocument } from "@/lib/api/lectures";
import { requestDeletion } from "@/lib/api/records";
import { isBudgetHeld, lectureErrorMessage, sessionToLecture } from "@/lib/lectures";

type Loaded = { kind: "loading" } | { kind: "ok" } | { kind: "error"; message: string };

export function RemoteLecturePrep({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const showToast = toast.show;
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const [session, setSession] = useState<Session | null>(null);
  // 처리가 끝나면 자동으로 뽑힌 용어를 받으려고 강연을 다시 불러온다
  const refreshSession = useCallback(() => {
    getLecture(id).then(setSession, () => {});
  }, [id]);
  const doc = useDocuments(id, showToast, refreshSession);
  const { docs, setDocs, working } = doc;
  const { saving: savingTerms, update: updateTerms } = useTerms(id, session, setSession, showToast);
  const [qrOpen, setQrOpen] = useState(false);
  const [reissueOpen, setReissueOpen] = useState(false);
  const [warn, setWarn] = useState(false);
  const [sttOpen, setSttOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [removingDoc, setRemovingDoc] = useState<SessionDocument | null>(null);
  const [delOpen, setDelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // 처음 불러오기 (API-15 + API-22)
  useEffect(() => {
    let stopped = false;
    Promise.all([getLecture(id), listDocuments(id)]).then(
      ([s, d]) => {
        if (stopped) return;
        // 준비 화면은 시작 전 강연만. 진행 중이면 대시보드, 끝났으면 리포트로(삭제된 강연만 목록으로)
        if (s.status === "LIVE") return router.replace(`/lectures/${id}/live`);
        if (s.status === "ENDED") return router.replace(`/lectures/${id}/report`);
        if (s.status !== "DRAFT") return router.replace("/lectures");
        if (s.my_role !== "HOST") return setLoaded({ kind: "error", message: "강연자만 준비 화면을 볼 수 있어요." });
        setSession(s);
        setDocs(d.items);
        setLoaded({ kind: "ok" });
      },
      (e) => {
        if (stopped) return;
        if (e instanceof ApiError && e.code === "AUTH_REQUIRED") return router.replace(`/login?next=${encodeURIComponent(`/lectures/${id}`)}`);
        setLoaded({ kind: "error", message: lectureErrorMessage(e) });
      },
    );
    return () => {
      stopped = true;
    };
  }, [id, router, setDocs]);

  if (loaded.kind === "loading") return <Screen>{null}</Screen>;
  if (loaded.kind === "error" || !session)
    return (
      <Screen>
        <TopBar back="/lectures" />
        <Empty emoji="⚠️" title="강연을 불러오지 못했어요" desc={loaded.kind === "error" ? loaded.message : undefined}>
          <Button href="/lectures">내 강연으로</Button>
        </Empty>
      </Screen>
    );

  const s = session;
  const lecture = sessionToLecture(s);
  const terms = s.terms ?? [];
  const allReady = docs.length > 0 && docs.every((d) => d.status === "READY");

  // 교안 삭제 (API-24). 처리 중인 교안도 지울 수 있다(처리를 멈춘다)
  async function removeDoc() {
    if (!removingDoc) return;
    setBusy(true);
    try {
      await doc.remove(removingDoc);
      setRemovingDoc(null);
      toast.show("교안을 삭제했어요");
    } catch (e) {
      toast.show(lectureErrorMessage(e), "coral");
    } finally {
      setBusy(false);
    }
  }

  // 시작 전 강연 삭제 (API-40 SESSION). 입장해 기다리던 청중은 입장이 취소된다
  async function removeLecture() {
    setBusy(true);
    try {
      await requestDeletion("SESSION", id);
      router.replace("/lectures");
    } catch (e) {
      setBusy(false);
      setDelOpen(false);
      toast.show(lectureErrorMessage(e), "coral");
    }
  }

  // QR 재발급 (API-17)
  async function reissue() {
    setReissueOpen(false);
    try {
      const r = await reissueJoinLink(id, s.version);
      setSession({ ...s, join_code: r.join_code, join_url: r.join_url, version: r.version });
      toast.show(`새 입장 코드 ${r.join_code}를 만들었어요. 이전 QR은 꺼졌어요`, "mint");
    } catch (e) {
      toast.show(lectureErrorMessage(e), "coral");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(s.join_url ?? "");
      toast.show("입장 링크를 복사했어요");
    } catch {
      toast.show(s.join_url ?? "", "ink");
    }
  }

  // 교안이 없어도 시작할 수 있다. 처리 중 · 실패 · 보류면 경고만 하고, 시작 전에 음성 인식 동의를 받는다
  function begin(force = false) {
    if (docs.length > 0 && !allReady && !force) return setWarn(true);
    setWarn(false);
    setSttOpen(true);
  }

  // STT 동의 (API-20) → 시작 (API-16 status=LIVE)
  async function startLecture() {
    setStarting(true);
    try {
      await setLectureConsent(id, "STT", true);
      await updateLecture(id, s.version, { status: "LIVE" });
      // 진행 화면의 "교안 추가"가 시작 뒤에 새로 더해진 용어를 알아보도록, 시작할 때의 사전을 남겨 둔다
      try {
        sessionStorage.setItem(baseTermsKey(id), JSON.stringify(terms));
      } catch {}
      // 시작한 강연의 준비 화면은 대시보드로 바로 넘어가므로 방문 기록에서 뺀다
      router.replace(`/lectures/${id}/live`);
    } catch (e) {
      setStarting(false);
      setSttOpen(false);
      toast.show(lectureErrorMessage(e), "coral");
      if (e instanceof ApiError && e.code === "VERSION_CONFLICT") getLecture(id).then(setSession, () => {});
    }
  }

  const failed = docs.find((d) => d.status === "FAILED");
  const held = docs.some(isBudgetHeld);

  return (
    <Screen>
      {toast.node}
      <TopBar back="/lectures" title="강연 준비" />

      <div className="flex-1 px-5 pb-32">
        <Bubble tone={lecture.tone}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <StatusPill status="ready" onColor />
              <p className="mt-2.5 text-[24px] font-extrabold leading-tight tracking-[-0.04em]">{lecture.title}</p>
              <p className="mt-1 text-sm text-ink/60">
                {lecture.date} {lecture.time}
              </p>
              {lecture.desc && <p className="mt-2 text-sm text-ink/75">{lecture.desc}</p>}
            </div>
            <Sticker size={44} rotate={10}>
              {lecture.emoji}
            </Sticker>
          </div>
        </Bubble>

        {/* 1. 교안 */}
        <Step n={1} title="교안 올리기" done={allReady} desc="교안 없이도 강연을 시작할 수 있어요. 진행 중에도 교안을 추가로 올릴 수 있어요.">
          <DocumentList docs={docs} live={false} uploading={doc.uploading} fileError={doc.fileError} onPick={doc.pick} onRetry={doc.retry} onRemove={setRemovingDoc} />
        </Step>

        {/* 2. 용어 사전 */}
        <Step n={2} title="전문용어 사전" done={terms.length > 0} desc="음성 인식이 한영 혼용 용어를 더 잘 알아듣도록 힌트로 써요.">
          <TermsPanel terms={terms} working={working} live={false} saving={savingTerms} onChange={updateTerms} />
        </Step>

        {/* 3. QR */}
        <Step n={3} title="청중 입장 QR" done desc="강연을 시작하면 청중이 이 QR로 들어와요.">
          <div className="flex items-center gap-4 rounded-[24px] bg-white p-4">
            <JoinQr code={s.join_code ?? ""} url={s.join_url} size={112} />
            <div className="flex-1">
              <p className="text-xs text-muted">입장 코드</p>
              <p className="text-3xl font-extrabold tracking-[0.2em]">{s.join_code}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="soft" icon="expand" onClick={() => setQrOpen(true)}>
                  크게 보기
                </Button>
                <Button size="sm" variant="ghost" icon="copy" onClick={copyLink}>
                  링크
                </Button>
                <Button size="sm" variant="ghost" icon="undo" onClick={() => setReissueOpen(true)}>
                  재발급
                </Button>
              </div>
            </div>
          </div>
        </Step>

        <button onClick={() => setDelOpen(true)} className="mt-10 flex w-full items-center justify-center gap-1.5 text-sm text-muted underline underline-offset-4">
          <Icon name="trash" size={15} /> 이 강연 삭제
        </button>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-paper via-paper to-transparent pb-7 pt-8">
        <div className="mx-auto px-5 md:max-w-3xl">
          <Button size="lg" icon="play" className="w-full" disabled={starting} onClick={() => begin()}>
            {starting ? "시작하는 중…" : "강연 시작"}
          </Button>
        </div>
      </div>

      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} code={s.join_code ?? ""} title={s.title} url={s.join_url} />

      <Modal open={reissueOpen} onClose={() => setReissueOpen(false)} title="입장 QR을 재발급할까요?">
        <p className="text-sm leading-relaxed text-muted">새 QR과 입장 코드가 만들어지고, 이전 QR · 코드 · 링크로는 더 이상 들어올 수 없어요. 이미 입장한 청중은 그대로 참여해요.</p>
        <div className="mt-6 flex gap-2">
          <Button variant="soft" className="flex-1" onClick={() => setReissueOpen(false)}>
            취소
          </Button>
          <Button className="flex-1" onClick={reissue}>
            재발급하기
          </Button>
        </div>
      </Modal>

      {/* [강연 시작] 경고: 교안 처리 중 / 실패 / 보류 */}
      <Modal open={warn} onClose={() => setWarn(false)}>
        <div className="flex flex-col items-center text-center">
          <Sticker size={56} rotate={-8}>
            {failed ? "⚠️" : "⏳"}
          </Sticker>
          <p className="mt-4 text-[22px] font-extrabold tracking-[-0.04em]">{failed ? "처리에 실패한 교안이 있어요" : held ? "교안 처리가 보류됐어요" : "교안을 아직 처리하고 있어요"}</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">지금 시작하면 AI가 그 교안을 근거로 쓰지 못해 더 많은 질문이 강연자에게 넘어올 수 있어요.</p>
        </div>
        <div className="mt-6 flex gap-2">
          {failed?.retryable ? (
            <Button
              variant="soft"
              className="flex-1"
              icon="undo"
              onClick={() => {
                setWarn(false);
                doc.retry(failed);
              }}
            >
              다시 시도
            </Button>
          ) : (
            <Button variant="soft" className="flex-1" onClick={() => setWarn(false)}>
              {failed ? "닫기" : "기다릴게요"}
            </Button>
          )}
          <Button className="flex-1" onClick={() => begin(true)}>
            그래도 시작
          </Button>
        </div>
      </Modal>

      <Modal open={!!removingDoc} onClose={() => setRemovingDoc(null)} title="교안을 삭제할까요?">
        <p className="rounded-2xl bg-white p-3.5 font-bold">{removingDoc?.file_name}</p>
        <p className="mt-3 text-sm leading-relaxed text-muted">교안 파일과 검색 색인이 지워지고 되돌릴 수 없어요. 교안에서 뽑은 전문용어는 그대로 남아요.</p>
        <div className="mt-6 flex gap-2">
          <Button variant="soft" className="flex-1" onClick={() => setRemovingDoc(null)}>
            취소
          </Button>
          <Button variant="danger" className="flex-1" disabled={busy} onClick={removeDoc}>
            삭제하기
          </Button>
        </div>
      </Modal>

      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="이 강연을 삭제할까요?">
        <p className="rounded-2xl bg-white p-3.5 font-bold">{s.title}</p>
        <p className="mt-3 text-sm leading-relaxed text-muted">교안과 입장 QR이 함께 지워지고 되돌릴 수 없어요. 이미 입장해 기다리던 청중은 입장이 취소돼요.</p>
        <div className="mt-6 flex gap-2">
          <Button variant="soft" className="flex-1" onClick={() => setDelOpen(false)}>
            취소
          </Button>
          <Button variant="danger" className="flex-1" disabled={busy} onClick={removeLecture}>
            {busy ? "삭제하는 중…" : "삭제하기"}
          </Button>
        </div>
      </Modal>

      <SttConsentModal open={sttOpen} onClose={() => setSttOpen(false)} onConfirm={startLecture} noFile={docs.length === 0} />
    </Screen>
  );
}
