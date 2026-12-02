"use client";

// 강연자 음성 인식 (설계서 6.2.5 · 7.3.10 · F3).
// 1) API-16으로 stt_status=RUNNING(서버는 CONNECTING으로 둔다) → 2) WebSocket으로 audio.start → audio.accepted
// → 3) 마이크 PCM을 0.1초 프레임으로 보낸다. 서버가 Gemini로 받아쓴 문장은 transcript.final(강연자에게만)로 오고,
// 30초 단위로 묶여 질문 근거 · 요약 노트에 쓰인다.
// 연결이 끊기면 같은 stream_id로 다시 audio.start를 보내고, 서버가 알려 준 next_sequence부터 이어 보낸다.
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { ApiError } from "@/lib/api/client";
import { getLecture, setLectureConsent, updateLecture, type SttStatus } from "@/lib/api/lectures";
import { useLiveEvents, type LiveEvent } from "@/lib/api/live";
import { lectureErrorMessage } from "@/lib/lectures";
import { FRAME_MS, MicCapture, MicFailure, buildFrame, clockMs } from "@/lib/stt";

type Phase = "off" | "starting" | "listening" | "paused";
type Line = { at: number; text: string };

/** 끊긴 동안 다시 보낼 수 있게 들고 있는 최근 프레임 수 (5초, 서버 버퍼와 같다) */
const RING = 50;
/** audio.accepted를 기다리는 최대 시간 */
const ACCEPT_TIMEOUT_MS = 15_000;
/** 이 시간 넘게 말소리가 없으면 마이크 확인을 안내한다 (F3-4) */
const SILENCE_MS = 30_000;
/** 이 음량(RMS)보다 크면 말소리로 본다 */
const VOICE_LEVEL = 0.012;

const micMessage = {
  denied: "마이크 권한이 꺼져 있어요. 주소창 왼쪽 아이콘에서 마이크를 허용한 뒤 다시 시작해 주세요.",
  notfound: "연결된 마이크를 찾지 못했어요. 마이크를 연결한 뒤 다시 시작해 주세요.",
  unsupported: "이 브라우저에서는 음성 인식을 쓸 수 없어요. 최신 Chrome · Edge · Safari를 써 주세요.",
  failed: "마이크를 열지 못했어요. 다른 프로그램이 마이크를 쓰고 있는지 확인해 주세요.",
} as const;

function sttErrorMessage(code: string) {
  switch (code) {
    case "STT_UNAVAILABLE":
      return "음성 인식 서버에 연결하지 못했어요. 잠시 후 다시 시작해 주세요.";
    case "SESSION_STATE_CONFLICT":
      return "다른 창에서 이 강연의 음성 인식을 하고 있어요. 그 창을 닫은 뒤 다시 시작해 주세요.";
    case "CONSENT_REQUIRED":
      return "이 강연의 음성 인식 동의가 필요해요.";
    case "SESSION_NOT_LIVE":
      return "진행 중인 강연에서만 음성 인식을 쓸 수 있어요.";
    default:
      return "음성 인식을 시작하지 못했어요. 다시 시도해 주세요.";
  }
}

export function SttPanel({ sid, initial }: { sid: string; initial: SttStatus }) {
  const [phase, setPhase] = useState<Phase>(initial === "PAUSED" ? "paused" : "off");
  const [degraded, setDegraded] = useState(false);
  const [missing, setMissing] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [level, setLevel] = useState(0);
  const [silent, setSilent] = useState(false);
  const [error, setError] = useState<{ text: string; consent?: boolean } | null>(null);

  const ws = useRef<WebSocket | null>(null);
  const mic = useRef<MicCapture | null>(null);
  const streamId = useRef<string | null>(null);
  const seq = useRef(0);
  const ring = useRef<{ seq: number; buf: ArrayBuffer }[]>([]);
  const accepted = useRef(false);
  const want = useRef(false);
  const lastVoice = useRef(0);
  const acceptTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);

  const stopMic = useCallback(() => {
    want.current = false;
    accepted.current = false;
    clearTimeout(acceptTimer.current);
    mic.current?.stop();
    mic.current = null;
    setLevel(0);
  }, []);

  const fail = useCallback(
    (text: string, consent = false) => {
      stopMic();
      setPhase("off");
      setError({ text, consent });
    },
    [stopMic],
  );

  // audio.start (처음 시작과 재연결 모두 같은 stream_id). 응답이 없으면 실패로 본다
  const sendStart = useCallback(() => {
    const sock = ws.current;
    if (!sock || sock.readyState !== WebSocket.OPEN || !streamId.current) return;
    accepted.current = false;
    sock.send(JSON.stringify({ type: "audio.start", data: { stream_id: streamId.current, sample_rate: 16_000, channels: 1 } }));
    clearTimeout(acceptTimer.current);
    acceptTimer.current = setTimeout(() => {
      if (want.current && !accepted.current) fail(sttErrorMessage("STT_UNAVAILABLE"));
    }, ACCEPT_TIMEOUT_MS);
  }, [fail]);

  const onFrame = useCallback((pcm: Int16Array, lv: number) => {
    if (!streamId.current) return;
    const s = seq.current++;
    const buf = buildFrame(streamId.current, s, pcm);
    ring.current.push({ seq: s, buf });
    if (ring.current.length > RING) ring.current.shift();
    if (lv > VOICE_LEVEL) lastVoice.current = Date.now();
    setLevel(lv);
    const sock = ws.current;
    if (accepted.current && sock?.readyState === WebSocket.OPEN) sock.send(buf);
  }, []);

  async function start() {
    setError(null);
    setPhase("starting");
    try {
      const m = new MicCapture();
      streamId.current = crypto.randomUUID();
      seq.current = 0;
      ring.current = [];
      lastVoice.current = Date.now();
      await m.start(onFrame);
      mic.current = m;
    } catch (e) {
      return fail(micMessage[e instanceof MicFailure ? e.kind : "failed"]);
    }
    // 일시정지 · 정지 상태면 API-16으로 다시 켠다 (서버는 CONNECTING으로 두고 audio.start를 기다린다)
    try {
      let s = await getLecture(sid);
      if (!["CONNECTING", "RUNNING", "DEGRADED"].includes(s.stt_status)) {
        try {
          s = await updateLecture(sid, s.version, { stt_status: "RUNNING" });
        } catch (e) {
          if (!(e instanceof ApiError && e.code === "VERSION_CONFLICT")) throw e;
          s = await getLecture(sid);
          await updateLecture(sid, s.version, { stt_status: "RUNNING" });
        }
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === "CONSENT_REQUIRED") return fail(sttErrorMessage("CONSENT_REQUIRED"), true);
      return fail(lectureErrorMessage(e));
    }
    want.current = true;
    sendStart();
  }

  async function consentAndStart() {
    try {
      await setLectureConsent(sid, "STT", true);
    } catch (e) {
      return setError({ text: lectureErrorMessage(e) });
    }
    void start();
  }

  // 일시정지: 서버가 남은 발화를 마저 받아쓰고 stt_status를 PAUSED로 바꾼다
  function pause() {
    const sock = ws.current;
    if (sock?.readyState === WebSocket.OPEN && streamId.current) sock.send(JSON.stringify({ type: "audio.stop", data: { stream_id: streamId.current } }));
    stopMic();
    setPhase("paused");
    setDegraded(false);
  }

  const onEvent = useCallback(
    (e: LiveEvent) => {
      const d = e.data;
      switch (e.type) {
        case "audio.accepted": {
          if (d.stream_id !== streamId.current || !want.current) return;
          clearTimeout(acceptTimer.current);
          accepted.current = true;
          setPhase("listening");
          // 서버가 아직 못 받은 프레임부터 다시 보낸다 (끊긴 동안 · 수락 전에 쌓인 것)
          const next = Number(d.next_sequence) || 0;
          for (const f of ring.current) if (f.seq >= next) ws.current?.send(f.buf);
          return;
        }
        case "transcript.final":
          if (typeof d.text === "string" && d.text.trim()) setLines((l) => [...l.slice(-199), { at: Number(d.start_ms) || 0, text: d.text as string }]);
          return;
        case "stt.status": {
          const st = d.status as SttStatus;
          if (st === "DEGRADED") {
            setDegraded(true);
            if (typeof d.missing_frames === "number") setMissing(d.missing_frames);
          } else if (st === "RUNNING") setDegraded(false);
          else if (want.current && (st === "PAUSED" || st === "STOPPED")) {
            // 다른 창에서 일시정지했거나 동의를 거뒀다: 서버가 스트림을 닫았으니 마이크도 끈다
            stopMic();
            setPhase("paused");
          }
          return;
        }
        case "session.updated":
          if (d.status === "ENDED" || d.status === "PURGED") stopMic();
          return;
        case "error":
          if (!want.current) return;
          if (typeof d.code === "string" && ["STT_UNAVAILABLE", "SESSION_STATE_CONFLICT", "CONSENT_REQUIRED", "SESSION_NOT_LIVE"].includes(d.code))
            fail(sttErrorMessage(d.code), d.code === "CONSENT_REQUIRED");
          return;
      }
    },
    [fail, stopMic],
  );

  const onSocket = useCallback(
    (sock: WebSocket | null) => {
      ws.current = sock;
      if (!sock) {
        accepted.current = false;
        return;
      }
      // 다시 연결됐다: 같은 스트림으로 이어서 보낸다
      if (want.current) sendStart();
    },
    [sendStart],
  );

  const live = useLiveEvents(sid, { onEvent, onSocket });

  // 화면을 떠나면 마이크를 끈다 (연결이 닫히면 서버도 스트림을 정리한다)
  useEffect(() => () => mic.current?.stop(), []);

  // 장시간 무음 경고 (F3-4)
  useEffect(() => {
    if (phase !== "listening") return;
    const t = setInterval(() => setSilent(Date.now() - lastVoice.current > SILENCE_MS), 1000);
    return () => {
      clearInterval(t);
      setSilent(false);
    };
  }, [phase]);

  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [lines]);

  const reconnecting = phase === "listening" && live !== "open";
  const badge: [string, string] =
    phase === "starting"
      ? ["bg-white/50 animate-pulse", "연결 중"]
      : phase === "paused"
        ? ["bg-honey", "일시정지"]
        : phase === "off"
          ? ["bg-white/30", "꺼짐"]
          : reconnecting || degraded
            ? ["bg-coral animate-ping", "불안정"]
            : ["bg-[#7cf7b6] animate-pulse", "인식 중"];

  return (
    <section className="overflow-hidden rounded-[28px] bg-ink text-white">
      <div className="flex items-center gap-3 p-4">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${phase === "listening" ? "bg-coral" : "bg-white/10"}`}>
          <Icon name="mic" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">음성 인식</p>
          <span className="flex items-center gap-1.5 text-xs text-white/70">
            <span className={`h-2 w-2 rounded-full ${badge[0]}`} />
            {badge[1]}
          </span>
        </div>
        {phase === "listening" && <Meter level={level} />}
        {phase === "listening" ? (
          <button onClick={pause} className="flex h-10 items-center gap-1 rounded-full bg-white/12 px-3 text-sm font-semibold hover:bg-white/20">
            <Icon name="pause" size={16} />
            일시정지
          </button>
        ) : (
          <button
            onClick={() => void start()}
            disabled={phase === "starting"}
            className="flex h-10 items-center gap-1 rounded-full bg-white px-3.5 text-sm font-semibold text-ink hover:bg-white/85 disabled:opacity-40"
          >
            <Icon name="play" size={16} />
            {phase === "paused" ? "다시 듣기" : phase === "starting" ? "연결 중…" : "음성 인식 시작"}
          </button>
        )}
      </div>

      <div ref={box} className="no-scrollbar h-56 space-y-2 overflow-y-auto border-t border-white/10 p-4" aria-live="polite">
        {error && (
          <div className="rounded-xl bg-coral/20 px-3 py-2 text-xs font-semibold text-coral">
            <p className="flex items-start gap-1.5">
              <Icon name="alert" size={13} className="mt-px shrink-0" />
              {error.text}
            </p>
            {error.consent && (
              <button onClick={() => void consentAndStart()} className="mt-2 rounded-full bg-white px-3 py-1 text-ink">
                음성 인식에 동의하고 시작
              </button>
            )}
          </div>
        )}
        {lines.length === 0 && !error && (
          <p className="whitespace-pre-line pt-14 text-center text-sm leading-relaxed text-white/55">
            {phase === "starting"
              ? "마이크에 연결하는 중이에요… 권한을 묻는 창이 뜨면 허용해 주세요."
              : phase === "listening"
                ? "듣고 있어요. 말씀하시면 문장이 끝날 때마다 여기에 받아써요."
                : "강연 발화를 받아써서 AI 답변의 근거와 요약 노트에 써요.\n음성은 저장하지 않아요."}
          </p>
        )}
        {lines.map((l, i) => (
          <p key={i} className={`flex gap-2 text-sm leading-relaxed ${i === lines.length - 1 ? "animate-rise text-white" : "text-white/60"}`}>
            <span className="shrink-0 pt-0.5 text-xs font-semibold text-white/35 tabular-nums">{clockMs(l.at)}</span>
            {l.text}
          </p>
        ))}
        {phase === "listening" && (reconnecting || degraded) && (
          <p className="pt-2 text-center text-xs text-coral">연결이 불안정해요 · 다시 연결하는 동안의 발화는 일부 인식되지 않을 수 있어요</p>
        )}
        {phase === "paused" && lines.length > 0 && <p className="pt-2 text-center text-xs text-honey">일시정지 중 · 이 동안의 발화는 인식하지 않아요</p>}
        {silent && (
          <p className="sticky bottom-0 flex items-center gap-1.5 rounded-xl bg-honey px-3 py-2 text-xs font-semibold text-ink">
            <Icon name="alert" size={14} className="shrink-0" />
            {SILENCE_MS / 1000}초 넘게 말소리가 들리지 않아요. 마이크가 꺼졌거나 음소거됐는지 확인해 주세요.
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3 text-xs text-white/50">
        <span className={missing ? "font-semibold text-coral" : ""}>{missing ? `인식 누락 약 ${Math.ceil((missing * FRAME_MS) / 1000)}초` : "인식 누락 없음"}</span>
        <span className="ml-auto">음성은 저장하지 않아요</span>
      </div>
    </section>
  );
}

// 실제 마이크 음량 막대
function Meter({ level }: { level: number }) {
  const v = Math.min(1, level * 12);
  return (
    <span className="flex h-6 items-end gap-0.5" aria-hidden>
      {[0.55, 0.85, 1, 0.75, 0.5].map((k, i) => (
        <span key={i} className="w-1 rounded-full bg-coral transition-[height] duration-100" style={{ height: `${Math.max(18, v * k * 100)}%` }} />
      ))}
    </span>
  );
}
