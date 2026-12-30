import { createSdkMcpServer, type SdkMcpToolDefinition, tool as sdkTool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import type { Words } from '#shared/phrases'
import type { Job } from '../agents/job'

/** For an answer that is more than text, such as a picture. */
type Answer = Awaited<ReturnType<SdkMcpToolDefinition['handler']>>

/**
 * Something Mimo can do. Every tool does the real thing in the project first,
 * then hands over the result, so a panel never shows anything made up.
 */
export interface Tool<Input extends z.ZodRawShape = z.ZodRawShape> {
  name: string
  /** What Claude reads to decide whether it needs this one. */
  description: string | ((job: Job) => string)
  /** Shown while it is busy. */
  doing: Words
  /** It may go on for a while without anyone watching. */
  takesLong?: boolean
  input: Input
  /** Answers Claude, usually in a sentence. What it throws, Claude hears about too. */
  run(input: z.output<z.ZodObject<Input>>, job: Job): Promise<string | Answer>
}

/** Only here so that `run` knows what `input` describes. */
export const defineTool = <Input extends z.ZodRawShape>(tool: Tool<Input>) => tool

/** What Claude calls the tools of a job, before their own name. */
export const PREFIX = 'mcp__stage__'

const text = (value: string): Answer => ({ content: [{ type: 'text', text: value }] })

/** Offers the tools to Claude, for one job. */
export const serveTools = (tools: Tool[], job: Job) => createSdkMcpServer({
  name: 'stage',
  alwaysLoad: true,
  tools: tools.map(({ name, description, input, run }) => sdkTool(name, typeof description === 'string' ? description : description(job), input, async (args) => {
    try {
      const answer = await run(args, job)
      return typeof answer === 'string' ? text(answer) : answer
    } catch (error) {
      // A failure is something Claude should hear about and work around, not the end of the turn.
      return { ...text(error instanceof Error ? error.message : String(error)), isError: true }
    }
  })),
})

// What several tools ask for.
export const Title = z.string().max(40).describe('Shown on the panel. Two to four words, in the person’s language.')
export const Show = z.boolean().default(true).describe('False to look for yourself without handing anything over.')
export const Path = z.string().default('/').describe('Path within the app.')
