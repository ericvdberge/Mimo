# Mimo

**atelier** is a workspace with a companion in it. Mimo, a small 3D character, listens, thinks, works, and then hands you what it made: a video, a diff, a screenshot, a test run. What it hands you are real, interactive panels.

Everything runs on sample data. No AI backend is connected yet.

## Run it

Needs Node 22 or later.

```bash
npm install
npm run dev        # http://localhost:3000
```

For a production build: `npm run build`, then `npm run preview`. Type checking: `npm run typecheck`.

## Try it

- Type a request and press Enter. Words like *diff*, *tests*, *screenshot*, *live*, *status* or *broke* choose the scenario. Anything else walks through them in turn.
- Press the microphone for a simulated transcript.
- Open **Demo**, bottom right, to present any sample or set any state. Keys 1 to 7 also switch states.
- Drag a panel by its title bar, or focus the title bar and use the arrow keys. Double-click it to expand.
- Put a panel away and it goes into Mimo's pocket, bottom left. Take it out again from there.
- Tap Mimo.

## How it fits together

```
app.vue                     the single page
config/
  motion.ts                 every animation and presentation timing
  mascot-look.ts            proportions and colours of the character
components/
  mascot/                   scene, model, animator, controller
  artifacts/                presentation layer, glass panel, one component per artifact type
  workspace/                header, input, caption, pocket, settings, demo controls
  ui/                       small shared controls
composables/                useMascot, useMascotAnimation, useArtifacts, usePresentation, useCompanion, useStage
stores/                     mascot, artifacts, workspace (Pinia)
services/companion/         backend interface, and the mock behind it
lib/
  mascot/                   geometry, rig, poses, IK, springs, props, animation engine (plain Three.js)
  presentation/             GSAP choreography, one act per artifact type
  stage/                    layout maths, and the bridge between canvas and DOM
data/demo-artifacts.ts      sample content
public/demo/                sample media, and the small app inside the live preview
```

Three rules hold it together:

1. **Per-frame values never enter Vue.** `Stage` owns them. Once per frame it updates the mascot, then writes panel transforms straight to the DOM, so hands and panels move together.
2. **States are poses.** Each state writes a flat set of numbers every frame and the engine blends them by weight, so any state can flow into any other. Hands are positions solved with inverse kinematics, which is how they can hold a prop or the edge of an HTML panel.
3. **Everything on stage starts as an event.** The demo buttons dispatch the same `CompanionEvent`s a backend would.

## Connect a real backend

Implement `CompanionBackend` from `services/companion/types.ts` and use it in place of `createMockCompanion()` in `composables/useCompanion.ts`:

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
3. Give it a prop in `lib/mascot/props.ts`, an act in `lib/presentation/choreography.ts`, and a size in `lib/stage/layout.ts`.

TypeScript points out any step you miss.
