// 입장 (API-18 · 19) 화면용 도우미: 서버 응답을 화면의 Lecture 모양으로 바꾸고, 오류 코드를 안내 문구로 바꾼다
import { ApiError, UNREACHABLE_MESSAGE, isUnreachable } from "./api/client";
import type { JoinPreview } from "./api/join";
import type { Lecture } from "./mock";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");

// "2026-11-27T05:00:00Z" → 기기 시간대 기준 "2026.11.27 (금)" · "14:00"
export function formatSchedule(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  return {
    date: `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} (${weekdays[d.getDay()]})`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

// 입장 화면 · 대기 화면이 쓰는 Lecture 모양으로. 서버에 없는 색 · 이모지는 기본값을 쓴다
export function previewToLecture(code: string, p: JoinPreview): Lecture {
  const { date, time } = formatSchedule(p.scheduled_at);
  return {
    id: `join-${code}`,
    title: p.title,
    date,
    time,
    desc: p.description ?? "",
    status: p.status === "LIVE" ? "live" : "ready",
    code,
    tone: "ocean",
    emoji: "🎤",
    file: null,
    audience: p.participant_count,
    glossary: [],
    host: p.host_display_name,
  };
}

export type JoinFailure = {
  message: string;
  /** 입장 코드 자체가 틀림 → 잘못 입력한 횟수에 센다 */
  badCode?: boolean;
  /** 회원 쿠키가 무효 → 다시 로그인해야 함 */
  relogin?: boolean;
  /** 이 강연의 SERVICE 동의를 철회한 회원 → 다시 동의해야 들어올 수 있음 */
  consentRequired?: boolean;
  /** 끝난 강연 → 회원은 보관함에서 볼 수 있음 */
  ended?: boolean;
};

export function joinFailure(e: unknown): JoinFailure {
  if (isUnreachable(e) || !(e instanceof ApiError)) return { message: UNREACHABLE_MESSAGE };
  switch (e.code) {
    case "JOIN_CODE_INVALID":
      return { message: "입장 코드를 찾을 수 없어요. 다시 확인해 주세요.", badCode: true };
    case "JOIN_CODE_REVOKED":
      return { message: "재발급돼서 더 이상 쓸 수 없는 코드예요. 강연장 화면의 새 코드를 입력해 주세요." };
    case "SESSION_ENDED":
      return { message: "이미 끝난 강연이에요. 회원으로 참여했다면 보관함에서 다시 볼 수 있어요.", ended: true };
    case "SESSION_FULL":
      return { message: "정원(50명)이 가득 찬 강연이에요. 자리가 나면 다시 들어와 주세요." };
    case "SESSION_STATE_CONFLICT":
      return { message: "내가 연 강연에는 청중으로 들어갈 수 없어요. 내 강연에서 열어 주세요." };
    case "CONSENT_REQUIRED":
      return { message: "이 강연에 들어가려면 서비스 이용 동의가 필요해요.", consentRequired: true };
    case "AUTH_REQUIRED":
      return { message: "로그인이 만료됐어요. 다시 로그인해 주세요.", relogin: true };
    case "RATE_LIMITED": {
      const wait = e.retryAfter ? `${Math.max(1, Math.ceil(e.retryAfter / 60))}분 뒤에` : "잠시 후";
      return { message: `입장 코드 입력 횟수를 넘었어요. ${wait} 다시 시도해 주세요.` };
    }
    case "VALIDATION_ERROR":
      return { message: "입력한 내용을 다시 확인해 주세요." };
    default:
      // AUTH_SERVICE_UNAVAILABLE 등: 같은 요청을 다시 보내면 같은 참가자로 이어진다
      return { message: "잠시 후 다시 시도해 주세요." };
  }
}

// ── 입장한 강연 기억하기 ──
// 입장 확인(API-18)은 강연 ID를 주지 않아서, 입장(API-19) 응답의 session_id와 참가 종류를 코드별로 이 기기에 남긴다.
// 질문 · 실시간 API가 강연 ID로 부르기 때문이다. 접근 권한은 아니다(권한은 서버의 쿠키로 확인한다)
const JOINED_KEY = "easyq.joined";

/** nickname: 게스트 닉네임. 새로고침해도 "게스트님"이 아니라 입력한 닉네임으로 보이게 남긴다 */
export type JoinedSession = { sessionId: string; guest: boolean; nickname?: string | null; at?: number };

function readJoined(): Record<string, JoinedSession> {
  try {
    return JSON.parse(localStorage.getItem(JOINED_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

export function rememberJoinedSession(code: string, sessionId: string, kind: "MEMBER" | "GUEST", nickname?: string | null) {
  try {
    const key = code.toUpperCase();
    const all = readJoined();
    const prev = all[key];
    delete all[key];
    // 다시 들어온 강연은 맨 뒤(최근)로 옮기고, 오래된 코드가 쌓이지 않게 최근 20개만 둔다
    const entry: JoinedSession = { sessionId, guest: kind === "GUEST", nickname: kind === "GUEST" ? (nickname ?? (prev?.sessionId === sessionId ? prev.nickname : null) ?? null) : null, at: Date.now() };
    const entries = Object.entries({ ...all, [key]: entry }).slice(-20);
    localStorage.setItem(JOINED_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // 저장소를 못 쓰면(사생활 보호 모드 등) 다음 방문 때 입장을 한 번 더 확인한다
  }
}

/** 강연에서 나가면(API-66) 이 기기의 입장 기록을 지운다. 다시 들어오려면 QR · 코드로 입장해야 한다 */
export function forgetJoinedSession(code: string) {
  try {
    const all = readJoined();
    delete all[code.toUpperCase()];
    localStorage.setItem(JOINED_KEY, JSON.stringify(all));
  } catch {}
}

/**
 * 게스트로 입장한 기록(guest)만 지운다. 이 브라우저에서 회원으로 로그인하면 게스트 쿠키는 덮어써지고, 로그아웃하면 회원 쿠키도 사라져
 * 예전 게스트 기록은 더는 맞지 않는다. 그대로 두면 회원인데도 게스트 닉네임 · 게스트 버튼으로 그려진다(#69)
 */
export function forgetGuestSessions() {
  try {
    const all = readJoined();
    const kept = Object.fromEntries(Object.entries(all).filter(([, j]) => !j?.guest));
    if (Object.keys(kept).length !== Object.keys(all).length) localStorage.setItem(JOINED_KEY, JSON.stringify(kept));
  } catch {}
}

/** 이 기기에서 입장한 강연 코드, 최근 순 */
export function joinedCodes(): { code: string; session: JoinedSession }[] {
  return Object.entries(readJoined())
    .filter(([, j]) => j && typeof j.sessionId === "string")
    .map(([code, session]) => ({ code, session }))
    .reverse();
}

export function joinedSession(code: string): JoinedSession | null {
  const j = readJoined()[code.toUpperCase()];
  return j && typeof j.sessionId === "string" ? j : null;
}

// 질문 화면에서 "홈으로"(잠깐 나가기)를 누른 뒤, 도착한 화면의 "참여 중인 강연" 카드 위에 참여가 유지된다는 안내를 한 번 띄운다
const KEPT_KEY = "easyq.keptJoin";

export function flashKeptJoin() {
  try {
    sessionStorage.setItem(KEPT_KEY, "1");
  } catch {}
}

export function hasKeptJoinFlash() {
  try {
    return sessionStorage.getItem(KEPT_KEY) === "1";
  } catch {
    return false;
  }
}

/** 안내를 실제로 보여 준 뒤에 지운다 (개발 모드처럼 effect가 두 번 돌아도 안내가 사라지지 않게) */
export function clearKeptJoinFlash() {
  try {
    sessionStorage.removeItem(KEPT_KEY);
  } catch {}
}
