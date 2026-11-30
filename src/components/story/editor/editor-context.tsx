"use client";

import { createContext, useContext } from "react";
import type { StoryIssue } from "@/features/story/types";
import type { DocumentImage } from "@/features/story/story-assets";

type EditorContextValue = {
  issuesByNode: Map<string, StoryIssue[]>;
  /** Source+handle pairs that already have an outgoing edge ("id:handle"). */
  connectedHandles: Set<string>;
  /** Images of the context's documents, offered as backgrounds. */
  docImages: DocumentImage[];
  /** Search term for the image search (the context's name). */
  contextName: string;
};

export const EditorContext = createContext<EditorContextValue>({
  issuesByNode: new Map(),
  connectedHandles: new Set(),
  docImages: [],
  contextName: "",
});

export const useEditorContext = () => useContext(EditorContext);
