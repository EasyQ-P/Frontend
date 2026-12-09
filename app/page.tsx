import Link from "next/link";
import { Avatar, Bubble, Logo, Sticker } from "@/components/Brand";
import { SignedInRedirect } from "@/components/SignedInRedirect";
import { Button, Screen } from "@/components/ui";

export default function Splash() {
  return (
    <Screen width="wide">
      <SignedInRedirect />
      <div className="flex flex-1 flex-col px-5 pb-8 pt-10 md:px-8 md:pb-12">
        <div className="flex items-center justify-between">
          <Logo className="text-[22px]" />
          <span className="text-right text-sm leading-tight">
            <span className="mr-1 inline-block h-1.5 w-1.5 -translate-y-0.5 rounded-full bg-coral" />
            강연 질문 서비스
          </span>
        </div>

        <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[1.15fr_1fr] lg:grid-rows-[auto_auto] lg:content-center lg:gap-x-16">
          <h1 className="mt-10 text-[34px] font-bold leading-[1.22] tracking-[-0.045em] text-ink/35 md:text-[48px] lg:col-start-1 lg:row-start-1 lg:mt-0 lg:self-end lg:text-[56px]">
            손 들기 애매한 질문,
            <br />
            <span className="text-ink">
              QR 찍고{" "}
              <Sticker size={30} rotate={-8} className="md:text-[44px]!">
                📱
              </Sticker>{" "}
              바로 물어보세요.
            </span>{" "}
            <br />
            AI가 먼저 <span className="text-ink">답해줄게요</span>{" "}
            <Sticker size={30} rotate={10} className="md:text-[44px]!">
              ✨
            </Sticker>
          </h1>

          {/* 시안의 Chats 말풍선 */}
          <div className="relative mt-8 space-y-1 md:mx-auto md:w-full md:max-w-lg lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-center">
            <Bubble tone="coral" className="z-30 mr-8 animate-rise">
              <div className="flex items-center gap-3">
                <Avatar name="민" size={40} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold">
                    익명의 청중{" "}
                    <span className="text-xs font-normal text-ink/55">
                      14:21
                    </span>
                  </p>
                  <p className="truncate text-sm text-ink/80">
                    방금 그 부분 다시 설명해 주실 수 있나요?
                  </p>
                </div>
                <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-xs font-bold text-white">
                  23
                </span>
              </div>
            </Bubble>
            <Bubble
              tone="honey"
              tail="right"
              className="z-20 ml-8 animate-rise [animation-delay:120ms]"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-lg text-white">
                  ✦
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold">
                    AI 답변{" "}
                    <span className="text-xs font-normal text-ink/55">
                      교안 14p 근거
                    </span>
                  </p>
                  <p className="truncate text-sm text-ink/80">
                    핵심만 정리하면, 세 단계로 나눠 볼 수 있어요…
                  </p>
                </div>
              </div>
            </Bubble>
          </div>

          <div className="mt-auto space-y-2.5 pt-10 md:mx-auto md:w-full md:max-w-md lg:col-start-1 lg:row-start-2 lg:mx-0 lg:mt-0 lg:self-start">
            <Button href="/join" size="lg" icon="qr" className="w-full">
              입장 코드로 참여하기
            </Button>
            <Button href="/login" variant="white" size="lg" className="w-full">
              로그인
            </Button>
            <p className="pt-2 text-center text-sm text-muted">
              처음이신가요?{" "}
              <Link
                href="/signup"
                className="font-semibold text-ink underline underline-offset-4"
              >
                회원가입
              </Link>
            </p>
          </div>
        </div>
      </div>
    </Screen>
  );
}
