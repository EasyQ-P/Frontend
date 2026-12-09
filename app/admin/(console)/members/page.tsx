"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminTitle, Dot, Panel } from "@/components/admin";
import { Avatar } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { Button, Empty, Field, Modal, Pill, Tabs, inputCls, useToast } from "@/components/ui";
import { listUsers, setUserStatus } from "@/lib/api/admin";
import { members as initialMembers, suspendReasons, userToMember, type Member, type MemberStatus } from "@/lib/admin";
import { adminErrorMessage, adminLoggedOut, adminLoginHref } from "@/lib/adminApi";
import { DEMO } from "@/lib/demo";
import { setAdmin } from "@/lib/store";

const statusLabel: Record<MemberStatus, string> = { active: "정상", suspended: "정지", unverified: "인증 대기", deleting: "탈퇴 처리 중" };
const statusDot: Record<MemberStatus, string> = { active: "bg-mint", suspended: "bg-coral", unverified: "bg-honey", deleting: "bg-ink/30" };

// 데모는 목업 회원, 실제 API는 회원 목록(API-45) · 정지 · 복구(API-46)
export default function AdminMembers() {
  const router = useRouter();
  const [list, setList] = useState<Member[]>(DEMO ? initialMembers : []);
  const [loading, setLoading] = useState(!DEMO);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | MemberStatus>("all");
  const [target, setTarget] = useState<Member | null>(null);
  const [reason, setReason] = useState(suspendReasons[0]);
  const [detail, setDetail] = useState("");
  // 정지 복구도 사유를 남긴다
  const [restoring, setRestoring] = useState<Member | null>(null);
  const [restoreReason, setRestoreReason] = useState("");
  const toast = useToast();
  const showToast = toast.show;

  useEffect(() => {
    if (DEMO) return;
    let stopped = false;
    listUsers().then(
      (r) => {
        if (stopped) return;
        setList(r.items.map(userToMember));
        setLoading(false);
      },
      (e) => {
        if (stopped) return;
        if (adminLoggedOut(e)) return (setAdmin(null), router.replace(adminLoginHref()));
        setLoading(false);
        showToast(adminErrorMessage(e), "coral");
      },
    );
    return () => {
      stopped = true;
    };
  }, [router, showToast]);

  const query = q.trim().toLowerCase();
  const shown = list.filter((m) => (tab === "all" || m.status === tab) && (!query || m.name.toLowerCase().includes(query) || m.email.includes(query)));
  const count = (s: MemberStatus) => list.filter((m) => m.status === s).length;

  function update(id: string, patch: Partial<Member>) {
    setList((l) => l.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }

  // 정지 (API-46). 진행 중인 강연은 강제 종료되고 로그인이 끊긴다
  async function suspend() {
    if (!target) return;
    const why = detail.trim() ? `${reason} — ${detail.trim()}` : reason;
    if (!DEMO) {
      setBusy(true);
      try {
        update(target.id, userToMember(await setUserStatus(target.id, "SUSPENDED", why)));
      } catch (e) {
        setBusy(false);
        return toast.show(adminErrorMessage(e), "coral");
      }
      setBusy(false);
    } else update(target.id, { status: "suspended", suspensionReason: why });
    toast.show(`${target.name} 님을 정지했어요. 다음 로그인부터 막혀요.`, "coral");
    setTarget(null);
    setDetail("");
  }

  // 복구 (API-46). 남은 로그인을 모두 끊은 뒤 정상으로 바꿔서 다시 로그인해야 한다
  async function restore() {
    if (!restoring || !restoreReason.trim()) return;
    if (!DEMO) {
      setBusy(true);
      try {
        update(restoring.id, userToMember(await setUserStatus(restoring.id, "ACTIVE", restoreReason.trim())));
      } catch (e) {
        setBusy(false);
        return toast.show(adminErrorMessage(e), "coral");
      }
      setBusy(false);
    } else update(restoring.id, { status: "active", suspensionReason: undefined });
    toast.show(`${restoring.name} 님을 복구했어요. 바로 로그인할 수 있어요.`, "mint");
    setRestoring(null);
    setRestoreReason("");
  }

  return (
    <>
      {toast.node}
      <AdminTitle desc="회원을 찾아 정지 · 복구해요. 둘 다 사유를 남겨요">회원 관리</AdminTitle>

      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-80">
          <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink/35" />
          <input className={`${inputCls} pl-11`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 또는 이메일 검색" />
        </div>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "all", label: "전체", count: list.length },
            { value: "active", label: "정상", count: count("active") },
            { value: "suspended", label: "정지", count: count("suspended") },
            { value: "unverified", label: "인증 대기", count: count("unverified") },
          ]}
        />
      </div>

      <Panel className="mt-4">
        {loading ? (
          <p className="py-10 text-center text-sm text-muted">불러오는 중…</p>
        ) : shown.length === 0 ? (
          <Empty title="찾는 회원이 없어요" emoji="🔍" />
        ) : (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="pb-2 font-medium">회원</th>
                  <th className="pb-2 font-medium">가입일</th>
                  <th className="pb-2 text-right font-medium">참여 강연</th>
                  <th className="pb-2 text-right font-medium">질문</th>
                  <th className="pb-2 pl-4 font-medium">상태</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id} className="border-b border-line align-middle last:border-0">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={m.name} size={36} className="!ring-0" />
                        <div className="min-w-0">
                          <p className="font-semibold">
                            {m.name}
                            {m.admin && <span className="ml-1.5 rounded-full bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white">ADMIN</span>}
                          </p>
                          <p className="truncate text-xs text-muted">{m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 text-ink/70">{m.joined}</td>
                    <td className="py-3 text-right">{m.joinedCount}</td>
                    <td className="py-3 text-right">{m.questionCount}</td>
                    <td className="py-3 pl-4">
                      <Pill className="bg-paper">
                        <Dot className={statusDot[m.status]} />
                        {statusLabel[m.status]}
                      </Pill>
                      {m.suspensionReason && m.status === "suspended" && <p className="mt-1 max-w-56 text-xs text-muted">{m.suspensionReason}</p>}
                      {m.status === "unverified" && <p className="mt-1 text-xs text-muted">이메일 인증 코드를 아직 입력하지 않았어요</p>}
                    </td>
                    <td className="py-3 text-right">
                      {m.status === "deleting" || m.status === "unverified" ? null : m.status === "suspended" ? (
                        <Button size="sm" variant="soft" onClick={() => setRestoring(m)}>
                          복구
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => setTarget(m)}>
                          정지
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal open={!!target} onClose={() => setTarget(null)} title={`${target?.name} 님을 정지할까요?`}>
        <p className="text-sm leading-relaxed text-muted">정지된 회원은 로그인할 수 없어요. 청중으로 참여 중인 강연에서는 바로 나가지고, 직접 진행 중인 강연이 있으면 강제 종료돼요.</p>
        <div className="mt-5 space-y-4">
          <Field label="정지 사유">
            <div className="flex flex-wrap gap-1.5">
              {suspendReasons.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`rounded-full px-3.5 py-2 text-sm font-semibold ${reason === r ? "bg-ink text-white" : "bg-white text-ink/60"}`}
                >
                  {r}
                </button>
              ))}
            </div>
          </Field>
          <Field label="상세 내용 (선택)">
            <textarea className={`${inputCls} h-24 resize-none`} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="확인한 내용을 적어 주세요" />
          </Field>
        </div>
        <div className="mt-6 flex gap-2">
          <Button variant="soft" className="flex-1" onClick={() => setTarget(null)}>
            취소
          </Button>
          <Button variant="danger" className="flex-1" disabled={busy} onClick={suspend}>
            정지하기
          </Button>
        </div>
      </Modal>

      <Modal open={!!restoring} onClose={() => setRestoring(null)} title={`${restoring?.name} 님을 복구할까요?`}>
        {restoring?.suspensionReason && <p className="rounded-2xl bg-white p-3.5 text-sm text-muted">정지 사유: {restoring.suspensionReason}</p>}
        <div className="mt-4">
          <Field label="복구 사유">
            <textarea className={`${inputCls} h-24 resize-none`} value={restoreReason} onChange={(e) => setRestoreReason(e.target.value)} placeholder="예: 소명 확인, 오인 정지" autoFocus />
          </Field>
        </div>
        <div className="mt-6 flex gap-2">
          <Button variant="soft" className="flex-1" onClick={() => setRestoring(null)}>
            취소
          </Button>
          <Button className="flex-1" disabled={!restoreReason.trim() || busy} onClick={restore}>
            복구하기
          </Button>
        </div>
      </Modal>
    </>
  );
}
