"use client";

// 페이지 이동 사이에 유지되는 데모 상태 (새로고침하면 초기화, 관리자 로그인만 탭 단위로 유지).
import { useSyncExternalStore } from "react";
import { DEMO } from "./demo";
import { forgetGuestSessions } from "./join";
import { me, type EndReason } from "./mock";
import type { LabelKind } from "./admin";

// 라벨 검수 결과: 고른 정답 근거(없으면 null)와 그에 따른 라벨, 또는 학습 제외
export type LabelDecision = { label: LabelKind | "exclude"; evidence: string | null };

type DemoState = {
  name: string;
  // 회원 로그인 여부와 마지막 로그인 시각. 탈퇴는 최근 10분 안에 로그인한 상태여야 한다
  authed: boolean;
  loginAt: number;
  // 앱을 연 뒤 서버 세션 확인(API-09)이 끝났는지. 끝나기 전에는 상단 메뉴에 "로그인"을 띄우지 않는다(깜빡임 방지)
  checked: boolean;
  // 서버 세션이 관리자(ADMIN) 계정인지. 관리자는 회원 탈퇴를 할 수 없다(API-40 403)
  isAdmin: boolean;
  // 가입했지만 아직 인증 코드를 입력하지 않은 계정. 인증 전에 로그인하면 코드 입력 화면으로 보낸다
  signup: { name: string; email: string; pw: string; verified: boolean } | null;
  deletedArchives: string[];
  deletedLectures: string[];
  endedLectures: string[];
  // 강연자가 시작한 강연 (DRAFT → LIVE). 대기 화면의 청중은 이 값이 바뀌면 질문 화면으로 넘어간다
  startedLectures: string[];
  // 이번 데모에서 종료된 강연의 종료 사유
  endReasons: Record<string, EndReason>;
  created: { id: string; title: string; date: string; time: string; desc: string } | null;
  // 게스트로 입장했을 때의 닉네임. null이면 회원으로 입장
  guestName: string | null;
  // 공개 질문에 남긴 내 필기 (질문 id → 필기)
  memos: Record<string, string>;
  // 재발급한 입장 코드 (강연 id → 새 코드). 이전 코드는 무효 (API-42)
  codes: Record<string, string>;
  // 회원 계정 단위 동의. 가입 때 받고 마이페이지에서 바꾼다 (API-48)
  consent: { keep: boolean; learn: boolean };
  // 이번 탭에서 입장 절차(동의 · 게스트 표시명)를 마친 강연 코드
  joinedCode: string | null;
  // 강연자가 지운 지난 강연 질문 기록
  deletedQuestions: string[];
  // 관리자 웹
  admin: string | null;
  servingVersion: string;
  retrained: boolean;
  labelDecisions: Record<string, LabelDecision>;
  // 데이터셋(ds-v4)에 병합한 확정 라벨 수. 재학습은 병합된 라벨로 한다 (설계 7장 병합 API)
  mergedLabels: number;
  // 한 번이라도 서빙했던 버전 (롤백 대상)
  servedVersions: string[];
};

let state: DemoState = {
  // 실제 서비스는 서버 세션(API-09)을 확인하기 전까지 이름을 비워 둔다. 목업 이름이 남의 계정처럼 보이지 않게
  name: DEMO ? me.name : "",
  authed: false,
  loginAt: 0,
  checked: DEMO,
  isAdmin: false,
  signup: null,
  deletedArchives: [],
  deletedLectures: [],
  endedLectures: [],
  startedLectures: [],
  endReasons: {},
  created: null,
  guestName: null,
  memos: {},
  codes: {},
  consent: { keep: true, learn: true },
  joinedCode: null,
  deletedQuestions: [],
  admin: null,
  servingVersion: "judge-v2",
  retrained: false,
  labelDecisions: {},
  mergedLabels: 0,
  servedVersions: ["judge-v1", "judge-v2"],
};

const listeners = new Set<() => void>();

export function setDemo(patch: Partial<DemoState> | ((s: DemoState) => Partial<DemoState>)) {
  const prev = state;
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  if (prev.authed !== state.authed || prev.name !== state.name || prev.loginAt !== state.loginAt) saveMember();
  listeners.forEach((l) => l());
}

// 회원 로그인 상태도 새로고침 뒤 복구한다. 실제 서비스에서는 앱이 뜰 때 CSRF 토큰 발급(API-06) → GET /me(API-09) 순서로
// 서버 세션을 확인하고, CSRF 토큰은 메모리에만 둔다. 데모에서는 표시명과 로그인 시각만 탭 단위로 남긴다
const MEMBER_KEY = "easyq-member";

function saveMember() {
  try {
    if (state.authed) sessionStorage.setItem(MEMBER_KEY, JSON.stringify({ name: state.name, loginAt: state.loginAt }));
    else sessionStorage.removeItem(MEMBER_KEY);
  } catch {}
}

function savedMember(): { name: string; loginAt: number } | null {
  try {
    const saved = sessionStorage.getItem(MEMBER_KEY);
    return saved ? (JSON.parse(saved) as { name: string; loginAt: number }) : null;
  } catch {
    return null;
  }
}

// 데모 모드: 탭에 남긴 값으로 복구
export function restoreMember() {
  const saved = savedMember();
  if (!saved || state.authed) return;
  setDemo({ authed: true, name: saved.name, loginAt: saved.loginAt });
}

// 실제 API: 서버 세션 확인 결과(API-06 → API-09)를 반영한다. 서버가 기준이고 탭에 남긴 값은 로그인 시각에만 쓴다
export function applyServerSession(user: { display_name: string; role: "MEMBER" | "ADMIN" } | null) {
  if (!user) {
    // 이름도 지운다. 남겨 두면 로그아웃 · 게스트 전환 뒤에도 이전 회원 이름이 상단 메뉴 · 내 정보에 보인다
    if (state.authed) forgetGuestSessions();
    setDemo({ authed: false, loginAt: 0, isAdmin: false, name: "", checked: true });
    return;
  }
  forgetGuestSessions();
  setDemo({ checked: true, authed: true, name: user.display_name, isAdmin: user.role === "ADMIN", loginAt: state.loginAt || savedMember()?.loginAt || 0 });
}

// 관리자 로그인은 새로고침해도 풀리지 않도록 sessionStorage에 남긴다
const ADMIN_KEY = "easyq-admin";

export function setAdmin(email: string | null) {
  try {
    if (email) sessionStorage.setItem(ADMIN_KEY, email);
    else sessionStorage.removeItem(ADMIN_KEY);
  } catch {}
  // 실제 서비스의 관리자 로그인은 서버 세션이 관리자(ADMIN)라는 뜻이다. 회원 화면이 이를 알고 막는다(#70)
  setDemo(email ? (DEMO ? { admin: email } : { admin: email, isAdmin: true, authed: true, checked: true }) : { admin: null, isAdmin: false });
}

export function restoreAdmin() {
  try {
    const email = sessionStorage.getItem(ADMIN_KEY);
    if (email) setDemo({ admin: email });
    return email;
  } catch {
    return null;
  }
}

export function useDemo() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
