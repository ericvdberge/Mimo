/**
 * How Claude Code runs here, so that a turn always comes to an end. A turn is only over once
 * everything it started is, and by default a command that takes too long moves
 * to the background, where it can go on for half an hour. Nobody sees it there,
 * and Mimo seems to hang. So every command has to end while Mimo waits for it.
 */
export const LIMITS = {
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
  /** For a command that does not say how long it needs, and the most one can ask for. */
  BASH_DEFAULT_TIMEOUT_MS: '120000',
  BASH_MAX_TIMEOUT_MS: '300000',
  /** Without an answer from Claude it would try ten times, which takes minutes. This is over in about ten seconds, and then it says what is wrong. */
  CLAUDE_CODE_MAX_RETRIES: '4',
}

/** Passes on what a run reports. After the result it gets a moment to wrap up, whatever may still be going on. */
export async function* untilDone<T extends { type: string }>(run: AsyncIterable<T> & { close: () => void }, grace = 5000) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let over = false
  try {
    for await (const message of run) {
      if (message.type === 'result') {
        over = true
        timer ??= setTimeout(() => run.close(), grace)
      }
      yield message
    }
  } catch (error) {
    // Closing it can end in an error, but by then the work was done.
    if (!over) throw error
  } finally {
    clearTimeout(timer)
  }
}
