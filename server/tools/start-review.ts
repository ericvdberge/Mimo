import { z } from 'zod'
import { SCENE_ICONS } from '#shared/review'
import { openReading, startWalk } from '../utils/walks'
import { defineTool } from './tool'

// Lengths are only advice here: what is too long is shortened. Refusing it would mean doing the whole review again.
const Scene = z.object({
  line: z.string().describe('What it comes down to, in one plain sentence. At most 90 characters.'),
  steps: z.array(z.object({
    icon: z.enum(SCENE_ICONS),
    who: z.string().describe('The person or part that does it, in everyday words. At most 24 characters.'),
    does: z.string().describe('What it does, in a few words. At most 48 characters.'),
    trouble: z.boolean().optional().describe('True where it goes wrong. At most one step, and the last one.'),
  })).min(2).max(5),
})

const Part = z.object({
  title: z.string().describe('What someone can do or notice now. Not the name of a file or a layer. At most 48 characters.'),
  goal: z.string().describe('What this part is for, in one plain sentence. At most 140 characters.'),
  focus: z.union([z.literal(1), z.literal(2), z.literal(3)]).describe('3 to read closely, 2 to walk through, 1 to skim.'),
  changes: z.array(z.object({
    file: z.string(),
    lines: z.string().optional().describe('The numbers in front of the lines, such as “12-40, 55”. Leave out for the whole file, or for what is left of it.'),
  })).min(1).describe('What belongs to it, in the order to read it.'),
  notes: z.array(z.object({
    file: z.string(),
    line: z.number().int().min(1).describe('The number in front of the line.'),
    title: z.string().describe('What is wrong, in a few words. At most 60 characters.'),
    text: z.string().describe('What happens because of it, and when. Two plain sentences at most. At most 280 characters.'),
  })).default([]).describe('Only what you would really bring up: a mistake, a risk, a question. Often there are none.'),
})

export const startReview = defineTool({
  name: 'start_review',
  description: 'Hands over the changes you read, divided into parts they can go through one by one, with a short animated story first. Every changed line belongs in exactly one part. Small gaps are filled in for you, and you hear which.',
  doing: { en: 'Working out what belongs together', nl: 'Uitzoeken wat bij elkaar hoort' },
  input: {
    before: Scene.describe('How it went before: the bug, or what was missing.'),
    after: Scene.describe('How it goes now. Tell it with the same people and parts, so the difference stands out.'),
    parts: z.array(Part).min(1).max(12).describe('In the order that explains it best. Three to seven is usually right.'),
  },
  async run(plan, { project, projectId, phrases, emit, log }) {
    const reading = openReading(project)
    const { walk, adjusted } = startWalk(project, projectId, reading, plan, phrases.rest)
    emit({ type: 'walk', walk })
    log({ en: `Divided ${reading.name} into parts`, nl: `${reading.name} in onderdelen verdeeld` })
    return `It is in their hands. They see the story first, then the ${walk.parts.length} parts, with your ${walk.notes.length} notes at the lines. From here they go on by themselves.${adjusted.length ? `\n\nThis was not quite right in your division, and has been put right. Do not hand it over again:\n${adjusted.map(it => `- ${it}`).join('\n')}` : ''}`
  },
})
