// 입장 API (설계서 API-18 · 19). 처리 서버는 backend.
// 입장은 로그인 전에도 부르므로 CSRF 없이 Origin 검사만 받는다
import { api, setCsrfToken } from "./client";

/** API-18 입장 전 강연 확인. 참가를 만들지 않는다 */
export type JoinPreview = {
  title: string;
  host_display_name: string;
  scheduled_at: string;
  description: string | null;
  status: "DRAFT" | "LIVE";
  participant_count: number;
  capacity: number;
  is_full: boolean;
  /** 로그인한 회원 · 기존 게스트가 이미 참가했으면 true (me !== null과 같은 값) */
  already_joined: boolean;
  /**
   * 지금 쿠키로 이 강연에 참여 중이면 그 참가 정보, 아니면 null(참여 전 · 나감 · 동의 철회 · 강연자 본인).
   * 화면의 이름 · 게스트 여부는 이 값으로 정한다. 백엔드 반영 전에는 없다(Backend#14, 2026-12-09)
   */
  me?: { participant_id: string; session_id: string; kind: "MEMBER" | "GUEST"; nickname: string | null } | null;
};

export type Participation = {
  participant_id: string;
  session_id: string;
  kind: "MEMBER" | "GUEST";
  /** 게스트 닉네임, 회원은 표시명 */
  nickname: string | null;
  session_status: "DRAFT" | "LIVE";
  expires_at: string;
  /** 게스트 첫 입장에만 (Set-Cookie와 함께) */
  csrf_token?: string | null;
};

export function getJoinPreview(code: string) {
  return api.get<JoinPreview>(`/join-codes/${encodeURIComponent(code.trim().toUpperCase())}`);
}

/**
 * API-19 입장. 회원은 join_code만 보낸다(계정 동의 사용). 게스트는 nickname과 service_consent가 필수다.
 * idempotencyKey: 같은 입장 시도를 다시 보낼 때(네트워크 오류 · 503) 같은 값을 넘기면 같은 참가자를 재사용한다
 */
export async function participate(
  input: { code: string; guest?: { nickname: string; training: boolean }; serviceConsent?: boolean },
  idempotencyKey: string,
) {
  const body: Record<string, unknown> = { join_code: input.code.trim().toUpperCase() };
  if (input.guest) {
    body.nickname = input.guest.nickname;
    body.service_consent = true;
    body.training_consent = input.guest.training;
  } else if (input.serviceConsent) {
    body.service_consent = true;
  }
  const p = await api.post<Participation>("/participations", body, { csrf: false, idempotencyKey });
  if (p.csrf_token) setCsrfToken(p.csrf_token);
  return p;
}

/**
 * API-66 강연 나가기(청중 퇴장). 204. 질문 · 답변은 남는다.
 * 게스트는 서버가 로그인 세션(쿠키)을 폐기하고, 회원은 로그인이 유지되며 다시 입장하면(API-19) 같은 참가로 이어진다.
 * 이미 나갔으면 다시 불러도 204, 끝난 강연은 409 SESSION_ENDED
 */
export function leaveLecture(sessionId: string) {
  return api.delete(`/sessions/${encodeURIComponent(sessionId)}/participation`);
}
