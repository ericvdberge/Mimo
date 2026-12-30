import { defineTool, Show, Title } from './tool'

export const runTests = defineTool({
  name: 'run_tests',
  description: 'Runs the tests in the project’s code and hands over the results. Not for testing something in the browser: that starts with make_test_plan.',
  doing: { en: 'Running the tests', nl: 'De tests draaien' },
  input: { title: Title, show: Show },
  async run({ title, show }, { project, phrases, present, emit, log, signal }) {
    const data = await project.test(signal)
    const cases = data.suites.flatMap(suite => suite.cases)
    const failed = cases.filter(test => test.status === 'failed')
    const passed = cases.filter(test => test.status === 'passed').length
    if (show) {
      present({ type: 'test-results', title, detail: data.command, data })
      emit({ type: 'state', state: failed.length ? 'ERROR' : 'SUCCESS' })
    }
    log({ en: 'Ran the tests', nl: 'Tests gedraaid' }, phrases.tally(passed, failed.length))
    const problems = failed.map(test => `- ${test.name}: ${test.error ?? 'no message'}`).join('\n')
    return `${passed} passed, ${failed.length} failed.${problems && `\n${problems}`}`
  },
})
