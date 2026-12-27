import '@fontsource/young-serif/400.css'
import './style.css'
import { TEAS, type Tea } from './teas'
import { createTimer, elapsed, formatTime, pause, start, strength } from './timer'

let tea: Tea = TEAS[1]!
let timer = createTimer()

const app = document.querySelector<HTMLElement>('#app')!
app.innerHTML = `
  <section class="cup" aria-hidden="true">
    <svg viewBox="0 0 420 360">
      <defs><clipPath id="bowl"><path d="M62 96h246c0 118-44 184-123 184S62 214 62 96Z" /></clipPath></defs>
      <g class="steam"><path d="M150 66c-14-16 12-26 0-44" /><path d="M186 58c-14-18 14-28 0-50" /><path d="M222 66c-14-16 12-26 0-44" /></g>
      <path class="handle" d="M300 128c58-18 88 12 74 52-12 34-52 44-96 38" />
      <path class="china" d="M50 86h270c0 134-50 206-135 206S50 220 50 86Z" />
      <g clip-path="url(#bowl)"><rect class="water" x="50" y="112" width="270" height="190" /><rect class="tea" x="50" y="112" width="270" height="190" /><path class="bag-shadow" d="M160 150h50v64h-50z" /></g>
      <path class="string" d="M185 150C185 112 214 96 246 84l16 34" />
      <path class="label" d="M248 112h30v34h-30z" />
      <path class="bag" d="M160 158l12-10h26l12 10v56h-50z" />
      <ellipse class="saucer" cx="185" cy="318" rx="170" ry="16" />
    </svg>
  </section>
  <section class="timer">
    <h1>Theetijd</h1>
    <p class="time" role="timer"></p>
    <p class="note"></p>
    <button class="go" type="button"></button>
  </section>
  <nav class="teas" aria-label="Soort thee">
    ${TEAS.map(t => `<button type="button" data-tea="${t.id}" style="--tea:${t.color}"><i></i>${t.name}<small>${t.steep / 60} min</small></button>`).join('')}
  </nav>
`

const time = app.querySelector<HTMLElement>('.time')!
const note = app.querySelector<HTMLElement>('.note')!
const go = app.querySelector<HTMLButtonElement>('.go')!

function render() {
  const passed = elapsed(timer, Date.now())
  const strong = strength(passed, tea.steep)
  const done = strong === 1
  if (done && timer.since !== null) timer = pause(timer, Date.now())

  app.style.setProperty('--tea', tea.color)
  app.style.setProperty('--strength', String(strong))
  app.classList.toggle('busy', timer.since !== null)
  time.textContent = formatTime(tea.steep - passed)
  note.textContent = done ? 'Klaar. Haal het zakje eruit.' : `Water van ${tea.water} graden`
  go.textContent = done ? 'Nog een kopje' : timer.since === null ? 'Start' : 'Pauze'
  for (const button of app.querySelectorAll<HTMLButtonElement>('[data-tea]')) {
    button.setAttribute('aria-pressed', String(button.dataset.tea === tea.id))
  }
}

go.addEventListener('click', () => {
  if (strength(elapsed(timer, Date.now()), tea.steep) === 1) timer = createTimer()
  timer = timer.since === null ? start(timer, Date.now()) : pause(timer, Date.now())
  render()
})

app.querySelector('.teas')!.addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('[data-tea]')?.dataset.tea
  const next = TEAS.find(t => t.id === id)
  if (!next) return
  tea = next
  timer = createTimer()
  render()
})

setInterval(render, 200)
render()
