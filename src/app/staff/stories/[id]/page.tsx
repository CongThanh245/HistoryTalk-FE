"use client";

import { useMemo } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { StoryEditor } from "@/components/story/editor/story-editor";
import { storyRepo } from "@/features/story/story-repo";
import { ROUTES } from "@/constants/routes";

export default function StoryEditorPage() {
  const { id } = useParams() as { id: string };
  // "Back" returns where the editor was opened from: the story list, else the story's context page.
  const fromList = useSearchParams().get("from") === "list";
  const repo = useMemo(
    () =>
      fromList
        ? { ...storyRepo, backHref: ROUTES.STAFF.STORIES, backLabel: "Về danh sách kịch bản" }
        : { ...storyRepo, backHref: ROUTES.STAFF.CONTEXT_DETAIL(id, "story"), backLabel: "Về sự kiện lịch sử" },
    [id, fromList],
  );
  return (
    <div className="absolute inset-0">
      <StoryEditor storyId={id} repo={repo} />
    </div>
  );
}
