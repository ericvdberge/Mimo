import { defineTool, Title } from './tool'

export const showActivity = defineTool({
  name: 'show_activity',
  description: 'Hands over a list of what you have done in this conversation. The app keeps that list itself.',
  doing: { en: 'Going back over my notes', nl: 'Mijn notities doorlopen' },
  input: { title: Title },
  async run({ title }, { project, journal, present }) {
    if (!journal.length) return 'Nothing has been done yet, so nothing was shown.'
    present({ type: 'activity', title, detail: project.name, data: { steps: structuredClone(journal) } })
    return `The list is in their hands:\n${journal.map(step => `${step.time} ${step.label}${step.detail ? ` (${step.detail})` : ''}`).join('\n')}`
  },
})
