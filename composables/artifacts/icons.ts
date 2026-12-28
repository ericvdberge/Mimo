import { AppWindow, Clapperboard, Film, GitCompare, Image, Layers, ListChecks, MessageSquareText, NotebookPen } from '@lucide/vue'
import type { Component } from 'vue'
import type { ArtifactType } from '#shared/artifact'

export const ARTIFACT_ICONS: Record<ArtifactType, Component> = {
  'video': Film,
  'git-diff': GitCompare,
  'screenshot': Image,
  'test-results': ListChecks,
  'review': MessageSquareText,
  'live-preview': AppWindow,
  'activity': NotebookPen,
  'story': Clapperboard,
  'parts': Layers,
}
