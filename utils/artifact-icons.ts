import { AppWindow, Film, GitCompare, Image, ListChecks, MessageSquareText, NotebookPen } from '@lucide/vue'
import type { Component } from 'vue'
import type { ArtifactType } from '~/types/artifact'

export const ARTIFACT_ICONS: Record<ArtifactType, Component> = {
  'video': Film,
  'git-diff': GitCompare,
  'screenshot': Image,
  'test-results': ListChecks,
  'review': MessageSquareText,
  'live-preview': AppWindow,
  'activity': NotebookPen,
}
