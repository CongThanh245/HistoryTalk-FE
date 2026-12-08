"use client";

import { useMemo } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { StoryEditor } from "@/components/story/editor/story-editor";
import { localKeys } from "@/features/saas/hooks-local-content";
import { localStoryRepo } from "@/features/story/story-repo";
import { ROUTES } from "@/constants/routes";

/** Teacher: visual-novel story of one of their local contexts (same editor as HistoryTalk's contexts). */
export default function LocalStoryEditorPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  // Opened from the story list: "back" returns there instead of the context's page.
  const fromList = useSearchParams().get("from") === "list";
  // The editor saves straight through the service; mark the cached local content stale after each save, or the
  // "Kể chuyện" tab (5 min cache, no refetch on mount) would still show the old story.
  const repo = useMemo(() => {
    const base = localStoryRepo(id);
    return {
      ...base,
      ...(fromList && { backHref: ROUTES.TEACHING.LOCAL_STORIES, backLabel: "Về danh sách kịch bản" }),
      save: async (doc: Parameters<typeof base.save>[0]) => {
        const where = await base.save(doc);
        void queryClient.invalidateQueries({ queryKey: localKeys.all });
        return where;
      },
    };
  }, [id, queryClient, fromList]);

  return (
    // map-page: the app shell drops its max width and padding, so the canvas fills the main area.
    <div className="map-page staff-theme absolute inset-0">
      <StoryEditor storyId={id} repo={repo} />
    </div>
  );
}
