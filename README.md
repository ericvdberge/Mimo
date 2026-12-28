<p align="center">
  <img src="docs/banner.webp" width="100%" alt="Mimo, a small robot made from a green chest of drawers, proudly holding up a photo of the app it just made">
</p>

<p align="center">
  <a href="#run-it">Run it</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#what-claude-can-do-here">What Claude can do</a> ·
  <a href="#the-voice">The voice</a> ·
  <a href="#how-it-fits-together">How it fits together</a>
</p>

**atelier** is a workspace with a companion in it. Mimo is a small robot made from an old chest of drawers, on one wheel. It listens, thinks, works, and then takes what it made out of a drawer and hands it to you: a video, a diff, a screenshot, a test run. What it hands you are real, interactive panels.

<p align="center">
  <img src="docs/screenshot.webp" width="100%" alt="The atelier workspace: a git diff on the left, Mimo in the middle, and in its hands a running app where someone is watering a fern">
</p>

Out of the box it runs on sample data. Connect Claude and it works on a real project, and with the voice installed you can simply talk to it.

## Run it

Needs Node 22 or later.

```bash
npm install
npm run dev        # http://localhost:3000, with sample data
```

### With Claude and a voice

```bash
npm run setup      # once: speech models (about 590 MB), a browser for screenshots, a practice project
cp .env.example .env
npm run dev
```

Put an API key from [platform.claude.com](https://platform.claude.com) in `.env`. Usage is billed to that account. Then switch on the microphone and say what you need. Mimo starts on `.playground`, a tea timer with a bug in it.

### Your own projects

At the top right you see which project Mimo works in. Press the name to switch, or choose **Open a folder** to add one from your machine. You can paste a path there too.

- Every project has its own conversation, its own drawers and its own running app, so you can go back and carry on. Reloading the page starts new conversations.
- Mimo does one thing at a time. To have it work on two projects at once, open a second tab and choose the other project there. Keep the microphone on in only one of them, or both will hear you.
- Taking a project off the list changes nothing in its folder. The list is in `.data/projects.json`.

The practice project is always on the list. To put another folder in its place, set `NUXT_COMPANION_PROJECT` in `.env`.

### Other ways to run it

You can also install one part: `npm run setup voice`, `browser` or `playground`. Speech works without Claude too.

For a production build: `npm run build`, then `npm run preview`. Type checking: `npm run typecheck`. `npm run preview` reads `.env`; if you start the server another way, set the variables yourself.

## Try it

<p align="center">
  <img src="docs/steps.webp" width="100%" alt="Mimo in five poses: it listens, thinks, works, opens a drawer and hands over a finished test report">
</p>

- Type a request and press Enter. Words like *diff*, *tests*, *review*, *screenshot*, *live*, *status* or *broke* choose the scenario. Anything else walks through them in turn.
- Switch on the microphone and just talk. It stays on: Mimo looks up when you start, answers when you stop, and goes on listening. Talk through its answer to interrupt. Without the voice installed you get one simulated sentence instead.
- Open **Demo**, bottom right, to present any sample or set any state. Keys 1 to 7 also switch states.
- Drag a panel by its title bar, or focus the title bar and use the arrow keys. Double-click it to expand.
- Click a line number in the diff to leave a comment. Mimo takes them one by one, also the ones you add while it is busy.
- Put a panel away and it goes back into its drawer. **Drawers**, bottom left, lists what is in there and takes it out again. Pictures and films live in the top one, changes, tests and reviews in the middle, the running app and the notes at the bottom.
- Tap Mimo.

## How it fits together

```
app.vue                     the single page
config/
  motion.ts                 every animation and presentation timing
  mascot-look.ts            proportions and colours of the character, and what goes in which drawer
components/
  mascot/                   scene, model, animator, controller
  artifacts/                presentation layer, glass panel, one component per artifact type
  workspace/                header, projects, input, caption, drawers, settings, demo controls
  ui/                       small shared controls
composables/                useMascot, useMascotAnimation, useArtifacts, usePresentation, useCompanion, useProjects, useStage
stores/                     mascot, artifacts, review, workspace (Pinia)
services/
  companion/                backend interface, with Claude and the sample data behind it
  voice/                    microphone, speaker, and how loud each of them is
server/
  api/                      status, conversation, projects, speech and media
  lib/                      Claude, its stage tools, the projects, the browser, the voice models
lib/
  mascot/                   parts, rig, poses, IK, springs, props, animation engine (plain Three.js)
  presentation/             GSAP choreography, one act per artifact type
  stage/                    layout maths, and the bridge between canvas and DOM
data/demo-artifacts.ts      sample content
playground/                 the practice project, copied to .playground by the setup
public/demo/                sample media, and the small app inside the live preview
```

Three rules hold it together:

1. **Per-frame values never enter Vue.** `Stage` owns them. Once per frame it updates the mascot, then writes panel transforms straight to the DOM, so hands and panels move together.
2. **States are poses.** Each state writes a flat set of numbers every frame and the engine blends them by weight, so any state can flow into any other. Hands are positions solved with inverse kinematics, which is how they can hold a prop or the edge of an HTML panel.
3. **Everything on stage starts as an event.** The demo buttons dispatch the same `CompanionEvent`s a backend would.

## What Claude can do here

`server/lib/agent.ts` runs Claude through the [Agent SDK](https://code.claude.com/docs/en/agent-sdk). It can read and change files inside the project, and it has tools that put things on stage:

| Ask for | Mimo hands you |
| --- | --- |
| a screenshot | the app as it looks now, on a computer or a phone |
| the tests | the results, from Vitest or Jest |
| what changed | the git diff |
| a film | a recording of the app being used, with chapters |
| to try it yourself | the running app |
| what it did | the steps so far |

You can attach pictures, PDFs and text files.

### Comments on the changes

Click a line number in a diff and write what should be different. Your comment joins a queue, and you can go on placing more while Mimo works.

- Mimo deals with one comment at a time, in the order you placed them. Each one says whether it is in line, being worked on, fixed or open.
- **Fixed** means the project really changed: the server compares the diff from before and after, and refuses the answer otherwise. A question, or something Mimo would rather not do, stays open with its reply. Reply to put it back in line.
- The diff updates after every comment, and the other comments move along with their code.
- A message you type or say goes first. The comment Mimo was on goes back in line and is picked up afterwards.
- **Stop** holds the queue, and so does an error. Press **Continue** in the panel to go on.
- **See all** hands you the whole list, which also lives in the middle drawer.

Every comment is a request that is billed, like a message. Comments are not kept when you reload the page, and they stay on this machine: they do not go to GitHub.

It expects a project that uses Git, Vite and Vitest. For other tools, add an `atelier.json` to the project that says how to start the app and how to get a Vitest or Jest report:

```json
{ "name": "My app", "dev": "npx next dev -p {port}", "test": "npx jest --json --outputFile={report}" }
```

If the app is already running and the tool refuses to start it twice, Mimo uses the one that runs.

**Safety.** Claude has no terminal and no web access here, and files outside the project are refused. It only works in folders you opened yourself, and your whole home folder is not one of them. Changes stay uncommitted so you can check them first. Running the tests or the app does run the project's own code, with the changes in it, so only point it at projects you trust. The server answers only to pages opened on this same machine; it is not made to be put online.

## The voice

Your voice never leaves your machine; only the text goes to Claude. While the microphone is on, that means everything it understands, also when you were talking to someone else, and every message is a request that is billed. Press the microphone again to switch it off. The models run inside the server, through [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx):

- **Listening:** NVIDIA Parakeet TDT 0.6b v3, 25 European languages (CC-BY-4.0)
- **Talking:** Supertonic 3, 31 languages (MIT)
- **Noticing that you speak:** Silero VAD

Between messages only the last few seconds of sound are kept, in memory. Coughs, keys and a bare "hm" are ignored, and so is Mimo's own voice coming back through the speakers. If you pause to think and go on before Mimo has started, both halves count as one request. While there is something you typed in the input, speech is ignored.

The microphone is still on the next time you open the page. Some browsers want one click first; Mimo asks for it.

Mimo's voice and pace, and how long a pause ends your message, are in `config/voice.ts`. The interface is in Dutch or English, after your browser. Mimo answers in the language you speak.

## Connect another backend

Implement `CompanionBackend` from `services/companion/types.ts` and choose it in `connect()` in `composables/useCompanion.ts`:

```ts
async function* respond(request, signal) {
  yield { type: 'state', state: 'THINKING' }
  // ...call your model or agent...
  yield { type: 'say', text: 'Here is the diff.' }
  yield { type: 'present', artifact }
}
```

## Add an artifact type

1. Describe its data in `types/artifact.ts`.
2. Write its panel in `components/artifacts/` and register it in `ArtifactPresentation.vue`.
3. Give it a drawer in `config/mascot-look.ts`, a prop in `lib/mascot/props.ts`, an act in `lib/presentation/choreography.ts`, and a size in `lib/stage/layout.ts`.

TypeScript points out any step you miss.
