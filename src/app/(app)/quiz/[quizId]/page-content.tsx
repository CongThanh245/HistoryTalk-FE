"use client";

import { use } from "react";
import { useQuizDetail } from "@/features/quiz/hooks";
import { QuizFlow } from "@/components/quiz/QuizFlow";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/constants/routes";

interface Props {
  params: Promise<{ quizId: string }>;
}

export default function QuizDetailRoute({ params }: Props) {
  const { quizId } = use(params);
  const router = useRouter();
  const { data: quiz, isLoading, isFetching } = useQuizDetail(quizId);

  if (isLoading || isFetching) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[var(--bg-content)]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={28} className="animate-spin text-accent-gold" />
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-muted">
            Đang tải...
          </p>
        </div>
      </div>
    );
  }

  if (!quiz) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-[var(--bg-content)]">
        <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-muted">
          Không tìm thấy bộ câu hỏi
        </p>
        <button
          onClick={() => router.push(ROUTES.QUIZ)}
          className="btn-crimson"
        >
          Quay lại
        </button>
      </div>
    );
  }

  return <QuizFlow quiz={quiz} />;
}
