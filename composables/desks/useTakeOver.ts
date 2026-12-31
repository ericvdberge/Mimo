import type { DeskWork, Taken } from '#shared/desk'

/** What the Mimo in front of you changed in its copy, and what you do with that. */
export function useTakeOver() {
  const workspace = useWorkspaceStore()
  const phrases = usePhrases()
  const { ask, endDesk } = useCompanion()
  const { present } = usePresentation()
  const { setState } = useMascot()

  const work = ref<DeskWork | null>(null)
  const clashes = ref<string[]>([])
  const pending = ref(false)
  const failed = ref(false)
  let latest = 0

  /** Looks again when it is done with something, and when you go to another one. */
  async function look() {
    const mine = ++latest
    const { id, copyOf } = workspace.desk
    const found = copyOf ? await $fetch<DeskWork>(`/api/desks/${id}/work`).catch(() => null) : null
    if (mine === latest) work.value = found
  }
  watch(() => [workspace.deskId, workspace.busy, workspace.popover === 'take'] as const, ([desk, busy], before) => {
    if (desk !== before?.[0]) {
      work.value = null
      clashes.value = []
      failed.value = false
    }
    if (!busy) void look()
  }, { immediate: true })

  /** One thing at a time, and it says so when that did not work. */
  async function attempt(what: () => Promise<unknown>) {
    if (pending.value) return
    pending.value = true
    failed.value = false
    try {
      await what()
    } catch (error) {
      console.error(error)
      failed.value = true
    } finally {
      pending.value = false
    }
  }

  const take = () => attempt(async () => {
    const { desk } = workspace
    const taken = await $fetch<Taken>(`/api/desks/${desk.id}/take`, { method: 'POST' })
    if (desk !== workspace.desk) return
    clashes.value = taken.clashes
    if (taken.clashes.length) return
    workspace.popover = null
    workspace.say(phrases.value.takenOver)
    setState('SUCCESS')
    await look()
  })

  /** Brings your changes to the copy, and has its Mimo put the two together. */
  const sortOut = () => attempt(async () => {
    const { desk } = workspace
    const { clashes: found } = await $fetch<Taken>(`/api/desks/${desk.id}/update`, { method: 'POST' })
    clashes.value = []
    workspace.popover = null
    if (found.length) void ask(desk, { text: phrases.value.clashed(found), attachments: [] })
  })

  const end = () => attempt(async () => {
    await endDesk(workspace.desk)
    workspace.popover = null
  })

  function showChanges() {
    const { desk } = workspace
    if (!work.value || !desk.project) return
    workspace.popover = null
    const { branch, patch } = work.value
    void present({ id: `work-${desk.id}`, type: 'git-diff', title: phrases.value.ui.changedFiles, detail: branch, isDemo: false, project: desk.project.id, data: { branch, message: desk.title, patch } }, true)
  }

  return { work, clashes, pending, failed, take, sortOut, end, showChanges }
}
