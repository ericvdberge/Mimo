import { AppWindow, Check, CircleDot, Clapperboard, Clock, Film, GitCompare, Hourglass, Image, Layers, ListChecks, LoaderCircle, MessageSquareText, NotebookPen, ThumbsUp } from '@lucide/vue'
import type { Component } from 'vue'
import type { ArtifactType, ReviewStatus } from '#shared/artifact'
import type { Ending } from '#shared/review'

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

export const STATUS_ICONS: Record<ReviewStatus, Component> = { open: CircleDot, queued: Clock, working: LoaderCircle, fixed: Check }

/** How a review ends. The thumb is the one you can also hold up to the camera. */
export const ENDING_ICONS: Record<Ending, Component> = { approve: ThumbsUp, wait: Hourglass }
