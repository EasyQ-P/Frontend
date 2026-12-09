"use client";

// 교안 올리기 · 전문용어 사전 (실제 API). 강연 준비 화면(LecturePrep)과 강연 진행 화면의 "교안 추가" 팝업(LiveDocsSheet)이 함께 쓴다.
// API-22 교안 상태 · API-21 업로드 · API-23 재시도 · API-24 교안 삭제 · API-25 용어 사전
// live: 강연 중(LIVE)이면 교안 삭제 · 재시도 · 용어 사전 직접 수정이 막힌다 (설계 6.2.3-7, API-25는 DRAFT 전용)
import { useCallback, useEffect, useRef, useState } from "react";
import { Sticker } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { MAX_MB, validateDeck } from "@/components/lecture";
import { Button, Sheet, inputCls } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { getLecture, listDocuments, retryDocument, saveTerms, uploadDocument, type Session, type SessionDocument } from "@/lib/api/lectures";
import { deleteDocument } from "@/lib/api/records";
import { documentFailReason, documentLine, isBudgetHeld, isWorking, lectureErrorMessage } from "@/lib/lectures";

// 전문용어 사전: 최대 100개, 용어당 1~40자 (API-25)
export const TERMS_MAX = 100;
export const TERM_LEN = 40;
// 처리 중인 교안 상태를 다시 묻는 간격
const POLL_MS = 3000;

type Toast = (text: string, tone?: "coral" | "mint" | "ink") => void;

// 교안 목록 · 업로드 · 재시도 · 삭제. 처리 중인 교안이 있으면 상태를 다시 묻고, 처리가 끝나면 자동으로 뽑힌 용어를 받으려고 onProcessed를 부른다
export function useDocuments(id: string, toast: Toast, onProcessed: () => void) {
  const [docs, setDocs] = useState<SessionDocument[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState("");
  const working = docs.some(isWorking);

  const refresh = useCallback(async () => {
    const d = await listDocuments(id);
    setDocs(d.items);
  }, [id]);

  useEffect(() => {
    if (!working) return;
    const t = setTimeout(() => {
      listDocuments(id).then(
        (d) => {
          setDocs(d.items);
          if (!d.items.some(isWorking)) {
            onProcessed();
            if (d.items.some((x) => x.status === "READY")) toast("교안 준비가 끝났어요!", "mint");
          }
        },
        () => {},
      );
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [docs, id, working, toast, onProcessed]);

  // 교안 업로드 (API-21)
  async function pick(f: File) {
    const err = await validateDeck(f);
    if (err) return setFileError(err);
    setFileError("");
    setUploading(true);
    try {
      await uploadDocument(id, f, crypto.randomUUID());
      await refresh();
      toast(`${f.name}을(를) 올렸어요. 처리하는 동안 다른 일을 해도 돼요.`);
    } catch (e) {
      setFileError(lectureErrorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  // 교안 처리 재시도 (API-23)
  async function retry(d: SessionDocument) {
    try {
      await retryDocument(id, d.document_id, crypto.randomUUID());
      await refresh();
    } catch (e) {
      toast(lectureErrorMessage(e), "coral");
    }
  }

  // 교안 삭제 (API-24). 처리 중인 교안도 지울 수 있다(처리를 멈춘다). 강연 중에는 부르지 않는다
  async function remove(d: SessionDocument) {
    await deleteDocument(id, d.document_id);
    await refresh();
  }

  return { docs, setDocs, working, uploading, fileError, refresh, pick, retry, remove };
}

// 용어 사전 저장 (API-25). 전체 목록을 덮어쓴다. 준비 중(DRAFT)에만 쓴다
export function useTerms(id: string, session: Session | null, setSession: (s: Session) => void, toast: Toast) {
  const [saving, setSaving] = useState(false);
  async function update(next: string[]) {
    if (!session) return;
    setSaving(true);
    try {
      const r = await saveTerms(id, session.version, next);
      setSession({ ...session, terms: r.terms, version: r.version });
    } catch (e) {
      toast(lectureErrorMessage(e), "coral");
      if (e instanceof ApiError && e.code === "VERSION_CONFLICT") getLecture(id).then(setSession, () => {});
    } finally {
      setSaving(false);
    }
  }
  return { saving, update };
}

// 강연을 시작한 뒤 교안에서 새로 더해진 용어를 알아보려고, 시작할 때의 사전을 이 탭에 남겨 둔다(준비 화면이 시작할 때 남김).
// 준비 화면을 거치지 않았으면(새로고침 · 다른 탭) 진행 화면을 처음 연 때의 사전을 기준으로 한다
export const baseTermsKey = (sid: string) => `easyq.baseTerms.${sid}`;

function readBaseTerms(sid: string): string[] | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(baseTermsKey(sid)) ?? "null");
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export function useFreshTerms(sid: string, terms: string[] | null): ReadonlySet<string> {
  useEffect(() => {
    if (!terms || readBaseTerms(sid) !== null) return;
    try {
      sessionStorage.setItem(baseTermsKey(sid), JSON.stringify(terms));
    } catch {}
  }, [sid, terms]);
  const base = terms ? (readBaseTerms(sid) ?? terms) : [];
  return new Set((terms ?? []).filter((t) => !base.includes(t)));
}

export function Step({ n, title, desc, done, children }: { n: number; title: string; desc?: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-3 flex items-center gap-2">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${done ? "bg-mint text-ink" : "bg-ink text-white"}`}>{done ? <Icon name="check" size={15} stroke={3} /> : n}</span>
        <h2 className="text-[19px] font-bold tracking-[-0.03em]">{title}</h2>
      </div>
      {desc && <p className="-mt-1 mb-3 text-sm text-muted">{desc}</p>}
      {children}
    </section>
  );
}

function DocPill({ d }: { d: SessionDocument }) {
  const [cls, label] = isBudgetHeld(d)
    ? ["bg-coral/20 text-coral-ink", "보류"]
    : d.status === "READY"
      ? ["bg-mint/25", "완료"]
      : d.status === "FAILED"
        ? ["bg-[#e5484d]/12 text-[#e5484d]", "실패"]
        : d.status === "PROCESSING"
          ? ["bg-honey/40", "처리 중"]
          : ["bg-sand", "처리 대기"];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{label}</span>;
}

// 교안 카드 목록 + 올리기 버튼
export function DocumentList({
  docs,
  live,
  uploading,
  fileError,
  onPick,
  onRetry,
  onRemove,
}: {
  docs: SessionDocument[];
  live: boolean;
  uploading: boolean;
  fileError: string;
  onPick: (f: File) => void;
  onRetry: (d: SessionDocument) => void;
  onRemove?: (d: SessionDocument) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="space-y-3">
        {docs.map((d) => (
          <div key={d.document_id} className="rounded-[24px] bg-white p-4">
            <div className="flex items-center gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${d.status === "FAILED" ? "bg-[#e5484d]/12 text-[#e5484d]" : "bg-sand text-ink"}`}>
                <Icon name="file" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{d.file_name}</p>
                <p className="text-xs text-muted">{documentLine(d)}</p>
              </div>
              <DocPill d={d} />
              {/* 강연 중에는 지울 수 없다: 이미 나간 답변의 근거라서 (설계 6.2.3-7) */}
              {!live && onRemove && (
                <button onClick={() => onRemove(d)} className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ink/5" aria-label={`${d.file_name} 삭제`}>
                  <Icon name="trash" size={16} />
                </button>
              )}
            </div>
            {isWorking(d) && (
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/8">
                <div className="h-full w-1/3 animate-pulse rounded-full bg-ink" />
              </div>
            )}
            {isBudgetHeld(d) && (
              <p className="mt-3 rounded-2xl bg-coral/12 p-3 text-sm text-ink/75">
                이번 달 AI 처리 예산 한도에 걸려 교안 처리를 잠시 멈췄어요.{live ? "" : " 교안 없이도 강연을 시작할 수 있어요."}
              </p>
            )}
            {d.status === "FAILED" && (
              <div className="mt-3 rounded-2xl bg-[#e5484d]/8 p-3">
                <p className="flex items-center gap-1.5 text-sm font-bold text-[#e5484d]">
                  <Icon name="alert" size={16} /> 처리에 실패했어요
                </p>
                <p className="mt-1 text-sm text-muted">{documentFailReason(d)}</p>
                {live ? (
                  <p className="mt-2 text-sm text-muted">강연 중에는 실패한 교안을 지우거나 다시 시도할 수 없어요. 아래에서 새 파일로 다시 올려 주세요.</p>
                ) : (
                  d.retryable && (
                    <Button size="sm" icon="undo" className="mt-3" onClick={() => onRetry(d)}>
                      다시 시도
                    </Button>
                  )
                )}
              </div>
            )}
          </div>
        ))}

        <button
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f) onPick(f);
          }}
          disabled={uploading}
          className={`flex w-full flex-col items-center rounded-[24px] border-2 border-dashed border-ink/15 bg-white px-4 transition-colors hover:border-ink/40 disabled:opacity-60 ${docs.length ? "py-4" : "py-8"}`}
        >
          {docs.length === 0 && (
            <Sticker size={44} rotate={-8}>
              📄
            </Sticker>
          )}
          <p className={`font-bold ${docs.length ? "text-sm" : "mt-3"}`}>{uploading ? "올리는 중…" : docs.length ? "교안 추가로 올리기" : "PDF · PPTX 교안을 끌어오거나 눌러서 선택"}</p>
          <p className="mt-1 text-xs text-muted">최대 {MAX_MB}MB · 텍스트가 없는 스캔 PDF는 읽을 수 없어요</p>
        </button>
      </div>
      <input ref={inputRef} type="file" accept=".pdf,.pptx" className="hidden" onChange={(e) => (e.target.files?.[0] && onPick(e.target.files[0]), (e.target.value = ""))} />
      {fileError && <p className="mt-2 text-center text-sm text-[#e5484d]">{fileError}</p>}
    </>
  );
}

// 전문용어 사전. 준비 중에는 직접 추가 · 삭제, 강연 중에는 보기만(API-25는 DRAFT 전용).
// fresh: 강연을 시작한 뒤 교안에서 새로 추가된 용어 (강연 중에만 "새로 추가" 표시)
export function TermsPanel({
  terms,
  working,
  live,
  saving,
  fresh,
  onChange,
}: {
  terms: string[];
  working: boolean;
  live: boolean;
  saving?: boolean;
  fresh?: ReadonlySet<string>;
  onChange?: (next: string[]) => void;
}) {
  const [newTerm, setNewTerm] = useState("");
  const full = terms.length >= TERMS_MAX;
  return (
    <div className="rounded-[24px] bg-white p-4">
      {terms.length === 0 ? (
        <p className="py-2 text-center text-sm text-muted">{working ? "교안에서 용어를 뽑는 중이에요..." : "교안을 올리면 자동으로 만들어져요."}</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {terms.map((term) => {
            const isNew = !!fresh?.has(term);
            return (
              <span key={term} className={`inline-flex items-center gap-1 rounded-full py-1 text-sm font-medium ${live ? "px-3" : "pl-3 pr-1.5"} ${isNew ? "bg-mint/40" : "bg-grape/35"}`}>
                {term}
                {isNew && <span className="rounded-full bg-ink px-1.5 py-px text-[10px] font-bold text-white">새로 추가</span>}
                {!live && onChange && (
                  <button onClick={() => onChange(terms.filter((x) => x !== term))} disabled={saving} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-ink/10" aria-label={`${term} 삭제`}>
                    <Icon name="x" size={12} stroke={3} />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
      {!live && onChange && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = newTerm.trim();
            setNewTerm("");
            if (!v || v.length > TERM_LEN || terms.length >= TERMS_MAX || terms.some((t) => t.toLowerCase() === v.toLowerCase())) return;
            onChange([...terms, v]);
          }}
          className="mt-3 flex gap-2 border-t border-line pt-3"
        >
          <input className={`${inputCls} min-w-0 flex-1 !py-2`} placeholder="용어 직접 추가 (40자 이내)" value={newTerm} onChange={(e) => setNewTerm(e.target.value)} maxLength={TERM_LEN} />
          <Button size="sm" variant="soft" icon="plus" type="submit" className="!h-auto" disabled={full || saving}>
            추가
          </Button>
        </form>
      )}
      {/* 처리 중인 교안의 자동 용어는 처리가 끝날 때 더해진다. 준비 중에 그 전에 사전을 저장하면 그 용어는 빠지고 다시 추가되지 않는다 (백엔드 M1) */}
      {working && !live && (
        <p className="mt-3 flex items-start gap-1.5 rounded-2xl bg-honey/30 px-3 py-2.5 text-xs leading-relaxed">
          <Icon name="clock" size={14} className="mt-px shrink-0" />
          교안 처리가 끝나면 용어가 더 추가될 수 있어요. 지금 사전을 고치면 처리 중인 교안의 용어가 빠질 수 있으니, 처리가 끝난 뒤에 고쳐 주세요.
        </p>
      )}
      {live && (
        <div className="mt-3 space-y-1.5 text-xs leading-relaxed text-muted">
          {working && (
            <p className="flex items-start gap-1.5">
              <Icon name="clock" size={14} className="mt-px shrink-0" />
              교안에서 용어를 뽑는 중이에요. 끝나면 여기에 새로 추가돼요.
            </p>
          )}
          <p className="flex items-start gap-1.5">
            <Icon name="mic" size={14} className="mt-px shrink-0" />새 용어는 음성 인식을 껐다 다시 켜면 반영돼요.
          </p>
          {full && (
            <p className="flex items-start gap-1.5">
              <Icon name="alert" size={14} className="mt-px shrink-0" />
              사전이 가득 찼어요(최대 {TERMS_MAX}개). 새 교안의 용어는 더 들어가지 않을 수 있어요.
            </p>
          )}
        </div>
      )}
      <p className="mt-2 text-right text-xs text-muted">
        {saving ? "저장 중… · " : ""}
        {terms.length} / {TERMS_MAX}개 · {live ? "강연 중에는 고칠 수 없어요" : "강연을 시작하면 고칠 수 없어요"}
      </p>
    </div>
  );
}

// 강연 진행 화면의 "교안 추가" 팝업. 페이지를 이동하지 않는다: 음성 인식(SttPanel)이 진행 화면 안에 있어 이동하면 마이크가 끊긴다
export function LiveDocsSheet({
  open,
  onClose,
  sid,
  terms,
  fresh,
  refreshSession,
  toast,
}: {
  open: boolean;
  onClose: () => void;
  sid: string;
  terms: string[];
  fresh: ReadonlySet<string>;
  refreshSession: () => void;
  toast: Toast;
}) {
  // 팝업을 열 때만 교안 목록을 불러온다. 닫혀 있는 동안은 요청하지 않는다
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="교안 추가"
      footer={
        <Button size="lg" className="w-full" onClick={onClose}>
          강연으로 돌아가기
        </Button>
      }
    >
      <LiveDocsBody sid={sid} terms={terms} fresh={fresh} refreshSession={refreshSession} toast={toast} />
    </Sheet>
  );
}

function LiveDocsBody({ sid, terms, fresh, refreshSession, toast }: { sid: string; terms: string[]; fresh: ReadonlySet<string>; refreshSession: () => void; toast: Toast }) {
  const d = useDocuments(sid, toast, refreshSession);
  const { refresh } = d;
  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);
  return (
    <>
      <p className="text-sm leading-relaxed text-muted">강연 중에도 교안을 추가로 올릴 수 있어요. 올린 교안은 처리가 끝나면 AI가 근거로 쓰고, 교안에서 뽑은 전문용어는 사전에 더해져요. 음성 인식은 계속 켜져 있어요.</p>
      <Step n={1} title="교안" done={d.docs.length > 0 && d.docs.every((x) => x.status === "READY")}>
        <DocumentList docs={d.docs} live uploading={d.uploading} fileError={d.fileError} onPick={d.pick} onRetry={d.retry} />
      </Step>
      <Step n={2} title="전문용어 사전">
        <TermsPanel terms={terms} working={d.working} live fresh={fresh} />
      </Step>
    </>
  );
}
