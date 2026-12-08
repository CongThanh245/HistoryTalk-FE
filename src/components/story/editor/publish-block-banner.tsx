"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleAlert, X } from "lucide-react";
import { findCharacter } from "@/features/story/story-assets";
import { parsePublishBlock } from "@/features/story/publish-block";
import type { StoryRepo } from "@/features/story/story-repo";

/** Why the server refused to publish, one row per character with a link to where it is fixed. */
export function PublishBlockBanner({
  message,
  cast,
  repo,
  onClose,
}: {
  message: string;
  /** Ids of the story's characters, to find the one a problem names. */
  cast: string[];
  repo: StoryRepo;
  onClose: () => void;
}) {
  const block = parsePublishBlock(message);
  const idByName = new Map(cast.map((id) => [findCharacter(id)?.name, id] as const));

  // A class-scope problem said in plain words: which classes see the character, which see the event, what to change.
  const [audience, setAudience] = useState<Record<string, { sentence: string; fix: string }>>({});
  useEffect(() => {
    if (block.kind !== "characters" || !repo.describeAudience) return;
    let live = true;
    for (const p of block.problems) {
      const id = idByName.get(p.name);
      if (p.section !== "classes" || !id) continue;
      repo.describeAudience(id).then((a) => live && a && setAudience((prev) => ({ ...prev, [p.name]: a }))).catch(() => {});
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per server message
  }, [message]);

  return (
    <div role="alert" className="flex shrink-0 items-start gap-3 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold-active-bg)] px-4 py-3 text-[13px]">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-[var(--accent-gold)]" />
      <div className="min-w-0 flex-1">
        <p className="font-bold text-[var(--accent-gold)]">
          {block.kind === "characters"
            ? `Chưa xuất bản được: học sinh sẽ không thấy ${block.problems.length} nhân vật`
            : "Chưa xuất bản được, kịch bản vẫn là bản nháp"}
        </p>

        {block.kind === "characters" ? (
          <ul className="mt-2 space-y-1.5">
            {block.problems.map((p, i) => {
              const id = idByName.get(p.name);
              const href = id && repo.characterHref?.(id, p.section);
              const plain = audience[p.name];
              const fix = plain?.fix ?? p.fix;
              return (
                <li key={`${p.name}-${i}`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {plain ? (
                    <span className="text-[var(--text-primary)]">{plain.sentence}</span>
                  ) : (
                    <>
                      <span className="font-semibold text-[var(--text-primary)]">{p.name}</span>
                      <span className="text-[var(--text-secondary)]">· {p.reason}</span>
                    </>
                  )}
                  {href ? (
                    <Link
                      href={href}
                      className="inline-flex items-center gap-1 rounded-sm border border-[var(--text-primary)] px-2 py-0.5 text-[12px] font-semibold hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
                    >
                      {fix} <ArrowRight className="size-3" />
                    </Link>
                  ) : (
                    <span className="text-[12px] text-[var(--text-muted)]">→ {fix}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-0.5 text-[var(--text-secondary)]">{block.message}</p>
        )}
        {block.kind === "characters" && (
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">Sửa xong, quay lại đây và bật Xuất bản lần nữa.</p>
        )}
      </div>
      {block.kind !== "characters" && (
        <Link
          href={repo.backHref}
          className="shrink-0 rounded-sm border border-[var(--text-primary)] px-3 py-1.5 text-[12.5px] font-semibold hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
        >
          {repo.backLabel}
        </Link>
      )}
      <button type="button" aria-label="Ẩn thông báo" onClick={onClose} className="shrink-0 cursor-pointer rounded-sm p-1 hover:bg-[var(--bg-deep)]">
        <X className="size-4" />
      </button>
    </div>
  );
}
