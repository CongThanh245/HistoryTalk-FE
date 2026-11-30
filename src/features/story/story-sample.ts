// A short worked example for first-time authors: every kind of step once, with the text telling them what to
// write there. It goes through the same path as an AI draft (draftToStory), so it is laid out and undoable.

import { draftToStory, type AiStoryDraft } from "./ai-draft";

/**
 * Sample story for a context. `speakerId` is a character of the context (the first one), or "narrator" when the
 * context has none yet — the steps then read as narration and the author picks a speaker later.
 */
export function sampleStory(contextName: string, speakerId: string | null, speakerName: string | null) {
  const speaker = speakerId ?? "narrator";
  const who = speakerName ?? "Nhân vật";
  const draft: AiStoryDraft = {
    title: `Kể chuyện: ${contextName}`,
    startId: "intro",
    warnings: [],
    steps: [
      {
        id: "intro", type: "line", speaker: "narrator", expression: "neutral", background: "scroll", sources: [], next: "hello",
        text: `[Người dẫn truyện — sửa câu này] Năm ấy, ${contextName} bắt đầu từ một buổi sáng như thế này…`,
      },
      {
        id: "hello", type: "line", speaker, expression: "neutral", background: null, sources: [], next: "pick",
        text: `[${who} tự giới thiệu và nói điều đang lo lắng — sửa câu này] Ta là ${who}. Trận này sẽ quyết định vận mệnh đất nước.`,
      },
      {
        id: "pick", type: "choice", speaker,
        prompt: "[Câu hỏi để người học chọn hướng đi — mỗi lựa chọn là một nhánh]",
        options: [
          { label: "Hỏi về kế hoạch", next: "plan" },
          { label: "Hỏi về quân địch", next: "enemy" },
        ],
      },
      {
        id: "plan", type: "line", speaker, expression: "neutral", background: null, sources: [], next: "check",
        text: "[Nhánh 1: nhân vật kể kế hoạch — sửa câu này]",
      },
      {
        id: "enemy", type: "line", speaker, expression: "neutral", background: null, sources: [], next: "check",
        text: "[Nhánh 2: nhân vật kể về đối phương — hai nhánh gặp lại nhau ở câu hỏi]",
      },
      {
        id: "check", type: "quiz", speaker, sources: [], next: "end", wrongNext: "explain",
        question: "[Câu hỏi kiểm tra điều vừa kể — chọn đáp án đúng ở khung bên phải]",
        answers: ["Đáp án đúng", "Đáp án sai"], correctIndex: 0,
        explanation: "[Giải thích ngắn vì sao đáp án đúng]",
      },
      {
        id: "explain", type: "line", speaker: "narrator", expression: "neutral", background: null, sources: [], next: "end",
        text: "[Trả lời sai thì đi qua bước này: nhắc lại ý chính rồi đi tiếp]",
      },
      {
        id: "end", type: "end",
        title: "[Tên chặng vừa hoàn thành]",
        summary: "[Tóm tắt 1–2 câu điều người học vừa biết]",
      },
    ],
  };
  return draftToStory(draft);
}
