"use client";

import { useMemo } from "react";
import { useParams } from "next/navigation";
import { StoryEditor } from "@/components/story/editor/story-editor";
import { storyRepo } from "@/features/story/story-repo";
import { ROUTES } from "@/constants/routes";

export default function StoryEditorPage() {
  const { id } = useParams() as { id: string };
  // The story belongs to its context: "back" returns to that context's page, not a separate story list.
  const repo = useMemo(
    () => ({ ...storyRepo, backHref: ROUTES.STAFF.CONTEXT_DETAIL(id, "story"), backLabel: "Về sự kiện lịch sử" }),
    [id],
  );
  return (
    <div className="absolute inset-0">
      <StoryEditor storyId={id} repo={repo} />
    </div>
  );
}
