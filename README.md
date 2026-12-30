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

Out of the box it runs on sample data. Connect Claude and it works on a real project, and with the voice installed you can simply talk to it. With a camera you can point at things too.

## Run it

Needs Node 22 or later.

```bash
npm install
npm run dev        # http://localhost:3000, with sample data
```

### With Claude and a voice

```bash
npm run setup      # once: speech models (about 590 MB), hand recognition (8 MB), a browser for screenshots, a practice project
cp .env.example .env
npm run dev
```

Mimo runs on Claude Code, which comes along with `npm install`. Are you logged in to Claude Code on this machine? Then you are done: Mimo uses that login, and what it does counts towards that account. Otherwise put an API key from [platform.claude.com](https://platform.claude.com) in `.env`. A key goes before a login, and its usage is billed to the account it belongs to. `claude auth status` shows which login there is.

Then switch on the microphone and say what you need. Mimo starts on `.playground`, a tea timer with a bug in it.

### Your own projects

At the top right you see which project Mimo works in. Press the name to switch, or choose **Open a folder** to add one from your machine. You can paste a path there too.

- Every project has its own conversation, its own drawers and its own running app, so you can go back and carry on. Reloading the page starts new conversations, except where you are going through a review.
- Mimo does one thing at a time in your folder. For more at once, [give other Mimos a job](#several-mimos-at-once).
- Taking a project off the list changes nothing in its folder. The list is in `.data/projects.json`.

The practice project is always on the list. To put another folder in its place, set `NUXT_COMPANION_PROJECT` in `.env`.

### Several Mimos at once

Point at the small faces at the top of the page and press **+** to give a new Mimo a job. Each has its own colour, conversation and drawers, and they all work at the same time. There are five at most.

- Green works in your own folder, as before. Every other Mimo works in a copy of the project, so nobody is in anyone’s way. A copy is a git worktree in `~/.mimo/copies`, on a branch that starts with `mimo/`. It starts at your last commit: what you did not commit yet is not in it.
- The faces show how it goes: red is waiting for you, violet has something to look at, green is done. Press a face to go to that Mimo. The square next to them shows all of them, and what you type there is a job for a new one.
- If another Mimo needs your permission, a card asks for it. You can answer without going there.
- **Take over** puts the work of a copy in your folder, next to your own changes and not committed. If someone else changed the same files, you see that first. If it is about the same lines, nothing is taken over, and Mimo can put the two versions together in its copy.
- **End job** throws the copy and its branch away. If there is work in it that you did not take over, it asks first.
- Jobs are still there after a reload or a restart. They go on for half an hour when the page is closed.
- A copy borrows the packages in `node_modules`. If a project needs more, such as an `.env` file or an install of its own, put the command for it in `atelier.json`: `{ "setup": "npm ci" }`.
- Every copy has its own running app, and its own window for your test environment, so you log in there again.
- Every Mimo uses Claude by itself, so three at work use it up three times as fast.

This needs Git 2.38 or later, and a project with at least one commit.

### Other ways to run it

You can also install one part: `npm run setup voice`, `gestures`, `browser` or `playground`. Speech and gestures work without Claude too.

For a production build: `npm run build`, then `npm run preview`. Type checking: `npm run typecheck`. Tests: `npm test`, which needs Node 22.15 or later. `npm run preview` reads `.env`; if you start the server another way, set the variables yourself.

## Try it

<p align="center">
  <img src="docs/steps.webp" width="100%" alt="Mimo in five poses: it listens, thinks, works, opens a drawer and hands over a finished test report">
</p>

- Type a request and press Enter. Words like *PR 12*, *diff*, *tests*, *review*, *screenshot*, *browser*, *live*, *status* or *broke* choose the scenario. Anything else walks through them in turn.
- Switch on the microphone and just talk. It stays on: Mimo looks up when you start, answers when you stop, and goes on listening. Talk through its answer to interrupt. Without the voice installed you get one simulated sentence instead.
- Press the hand next to the microphone and [use your hands](#with-your-hands): point at a line, pinch, say what should be different, and hold up a thumb.
- Open **Demo**, bottom right, to present any sample or set any state. Keys 1 to 7 also switch states.
- Drag a panel by its title bar, or focus the title bar and use the arrow keys. Double-click it to expand.
- Markdown in a diff opens as a page. The button above it switches between the page and the changed lines.
- Click a line number in the diff to leave a comment. Mimo takes them one by one, also the ones you add while it is busy.
- Put a panel away and it goes back into its drawer. **Drawers**, bottom left, lists what is in there and takes it out again. Pictures and films live in the top one, changes, tests and reviews in the middle, the running app and the notes at the bottom.
- Press **+** between the faces at the top to [have several work at once](#several-mimos-at-once). A request with *push* in it makes that Mimo ask you something. Samples have no copy, so there is nothing to take over.
- Tap Mimo.

## How it fits together

```
app.vue                     the single page
components/                 the small shared controls, and per part:
  mascot/                   scene, model, animator, controller
  artifacts/                presentation layer, glass panel, one component per artifact type
  gestures/                 the hands on the page, and the small mirror
  desks/                    several Mimos: the faces at the top, all of them together, a new job, taking work over
  workspace/                header, projects, input, caption, drawers, settings, demo controls
composables/                the language and workspace store, and per part its use* files, its stores and what they need:
  mascot/                   look, motion, rig, poses, IK, springs, props, animation engine (plain Three.js)
  artifacts/                the stage between canvas and DOM, layout maths, GSAP choreography, comments, going through a review, sample content
  gestures/                 the camera, reading hands, and what they do to the page
  companion/                the conversation, with Claude and the sample data behind it, projects, microphone and speaker
shared/                     what page and server both use: types, phrases, diffs, voice settings
server/
  api/                      status, conversation, questions, projects, jobs, reviews, speech and media
  agents/                   running Claude: the request, the job, what Mimo is told and may do
  orchestrator/             the jobs with a Mimo of their own, and their copies of the project
  tools/                    what Mimo can do, one file per tool
  utils/                    the projects, dividing changes into parts, GitHub, the browser and the window you share, the voice models
tests/                      the diffs, dividing them into parts, gestures, commands that never end, letting Mimo do everything, whose voice it is, copies and taking them over, and the agent and its tools
playground/                 the practice project, copied to .playground by the setup
public/mimo/                every Mimo in every colour, for where it is small
public/demo/                sample media, and the small app inside the live preview
```

Nuxt imports the `use*` files in `composables/` and everything in `server/utils/` by itself. The other files are imported by name.

Three rules hold it together:

1. **Per-frame values never enter Vue.** `Stage` owns them. Once per frame it updates the mascot, then writes panel transforms straight to the DOM, so hands and panels move together.
2. **States are poses.** Each state writes a flat set of numbers every frame and the engine blends them by weight, so any state can flow into any other. Hands are positions solved with inverse kinematics, which is how they can hold a prop or the edge of an HTML panel.
3. **Everything on stage starts as an event.** The demo buttons dispatch the same `CompanionEvent`s a backend would.

## What Claude can do here

`server/agents/run.ts` runs Claude through the [Agent SDK](https://code.claude.com/docs/en/agent-sdk). It can read and change files inside the project, use the [terminal and the project’s own skills](#the-terminal-and-your-skills), and it has tools that put things on stage:

| Ask for | Mimo hands you |
| --- | --- |
| a screenshot | the app as it looks now, on a computer or a phone |
| the tests | the results, from Vitest or Jest |
| what changed | the git diff |
| a film | a recording of the app being used, with chapters |
| to try it yourself | the running app |
| to test something in the browser | a test plan, with every step ticked off while Mimo does it |
| a review of a pull request or a branch | the changes, divided into parts to go through together |
| what it did | the steps so far |

You can attach pictures, PDFs and text files.

### The terminal and your skills

Mimo can run commands in the project folder, on your machine and with your logins. It knows the skills in `.claude/skills` of the project too, so you can say *use our skill to get PR 12*.

- Commands that only look around in the project, such as `git log`, just run. So do creating, copying and changing files inside it, which it could do without a terminal as well.
- Before anything else, including moving or removing files, Mimo shows you the command and what it is for. Press **Go ahead** or **No**, or say or type a plain yes or no. Any other message stops what it was doing.
- A command gets two minutes, or up to five if Mimo asks for them. Then it is stopped, and nothing goes on in the background.
- **Don’t ask again** covers what the button says, for the rest of the conversation. That can be more than this one command: `gh pr` is about looking at a pull request, but also about merging one.
- To not be asked at all, [let it do everything](#without-being-asked).
- What a skill lists under `allowed-tools` runs without asking while Mimo uses that skill. Permissions in the project’s `.claude/settings.json` do not count here.
- Skills in your home folder are not used, only those of the project.

### Without being asked

Tired of pressing **Go ahead**? Run this once, in the folder of Mimo, and start Mimo again:

```bash
npm run allow-all        # npm run allow-all off has it ask again
```

From then on Mimo runs every command, works on every site and reaches files outside the project without asking. It holds for every project and every conversation, also after a restart. It is the line `NUXT_COMPANION_ALLOW=everything` in `.env`.

- Commands have the rights of the terminal you started Mimo in. If they need administrator rights, on Windows for instance, open that terminal as administrator and run `npm run dev` there. That goes for every time you start Mimo, and only then: `allow-all` does not raise any rights by itself.
- Nobody reads a command before it runs any more. That includes one that a pull request, a web page or a file in the project talked Mimo into, and it runs with your logins. So use this only with projects and pull requests you trust, and preferably not as administrator.
- Some things stay as they are: a command still stops after five minutes, Mimo does not see a page where a password is filled in, a review is only finished when you ask for it, and changes that are not in your folder can only be talked about.

### Your test environment, with your login

Mimo has a browser window that you share. It opens on your screen, you log in there yourself, and Mimo goes on from there.

1. Put the address in an `atelier.json` in the project: `{ "site": "https://test.example.com" }`. Or just name it when you ask.
2. Say *test on the test environment whether I can place an order*. Mimo asks whether it may work on that site, and the window opens.
3. If you have to log in, Mimo waits. Log in in the window, with whatever your company asks for, and say you are done.

Mimo first makes a plan and hands it to you in the tests panel: the steps, and what should happen at each. Then it does them one by one in the window, and you see which one it is on, what passed, what failed and what it saw. The app itself can be tested this way too: *test in the browser whether the timer stops*.

- A plan has as many steps as it takes. The list scrolls along with the step Mimo is on, unless you scroll away to read something.
- A step only passes after Mimo really did it and saw the page. What it saw there is its own judgement.
- If a step fails, Mimo goes on with the rest, and skips what can no longer be tried.
- If it has to stop halfway, for a login or because you pressed **Stop**, it can go on with the same plan. Just ask.

- The login stays, also after you close the window or restart Mimo, until the site itself ends it. Every project has its own.
- It is not the browser you use every day. Mimo cannot reach what you are logged in to there.
- Mimo asks per site. **Go ahead** counts for this one request, **Don’t ask again** for the rest of the conversation. It does not see pages of other sites, such as the login page of your company, nor a page where a password is filled in. It only fills in passwords in the app of the project itself.
- What it does see goes to Claude: what is on the page, and a picture of it. So use an environment with test data. What Mimo does there, it does in your name.
- The logins are in `.data/browser`. Remove that folder to log out everywhere.

### Comments on the changes

Click a line number in a diff and write what should be different. Your comment joins a queue, and you can go on placing more while Mimo works.

- Mimo deals with one comment at a time, in the order you placed them. Each one says whether it is in line, being worked on, fixed or open.
- **Fixed** means the project really changed for that comment: the server compares the diff from before and after, and refuses the answer otherwise. A question, or something Mimo would rather not do, stays open with its reply. Reply to put it back in line.
- The diff updates after every comment, and the other comments move along with their code.
- A message you type or say goes first. The comment Mimo was on goes back in line and is picked up afterwards.
- **Stop** holds the queue, and so does an error. Press **Continue** in the panel to go on.
- **See all** hands you the whole list, which also lives in the middle drawer.

Every comment is a request that is billed, like a message. Comments are not kept when you reload the page, except those in a review. They stay on this machine, unless you send them along at the end of a review.

### Markdown

A markdown file opens as a page: the whole file, with tables, lists and pictures, and with what is new marked, unless the whole file is new. The button above it switches to the changed lines and back.

- Comments go on the lines, and so do lines that were taken out. If Mimo noted something in a file, it opens on its lines.
- Click a checkbox to tick it off. That changes the file in your folder right away, without asking Mimo. In a pull request that is not in your folder you can only look.
- If the file has moved on since the diff was made, you see only the text around the changes.
- Pictures from the project are shown. Of those from the web you only see the description, because loading them would tell someone else that you are reading.
- Scripts, styles and forms inside the markdown are left out.

### Going through a pull request together

Ask Mimo to review a pull request by number, or the branch you are on. A list of 30 changed files says little, so it hands you something else:

1. **What it is about.** A short film: how it went before, and how it goes now.
2. **The overview.** The changes as a handful of parts, each one thing that works differently now, from the screen down to the server. Every part says whether to read it closely, walk through it or skim it, and where Mimo found something.
3. **One part at a time.** You only see the lines that belong to it, with Mimo’s notes at the lines. New lines of other parts can stand around them in grey. Leave comments as usual: Mimo takes them one by one, and lines that come in while you look light up. **Just note it** keeps a comment without asking Mimo to do anything.
4. **Seen** ticks the part off and brings you back to the overview. If a fix changes a part you had ticked off, it asks you to look again.
5. **What’s left** lists what is still open. Leave out what you do not agree with, and press **Approve** or **Wait for author**, or just say so. Mimo puts it on the pull request, with the rest as comments at their lines.

Mimo divides by line, not by file: a file that serves three purposes shows up in three parts. The server makes sure that every changed line is in exactly one part, so nothing goes unseen. What Mimo left out goes along with the rest of its file, or gets a part of its own at the end. It also builds the diff of each part itself. Lock files and other generated files count as one block, with nothing to read.

- Pull requests come from GitHub through the [GitHub CLI](https://cli.github.com), with the account that is logged in on this machine. Without it, Mimo can still get one with git, but without its title. If the pull requests are somewhere else, Mimo finds out from the project how to get them.
- Finishing works wherever the project can do it. Mimo knows nothing about any platform by itself: Claude looks at the skills of the project, then at what its documents say, then at the git remote and the tools you are logged in to, and otherwise uses the browser you share. So “waiting for author” can be “request changes” somewhere else. To have it go your way every time, describe it in a skill in `.claude/skills` of the project.
- If you reviewed a branch, Mimo first finds the pull request it belongs to. If it is not sure which one that is, it changes nothing and says so.
- Afterwards Mimo looks the pull request up again, and only says it is done if your verdict is there. If something is in the way, you hear what. It is asked not to approve if the author added something since you read it.
- What Mimo fixed in your folder is not in the pull request until you commit and push it.
- Your folder stays as it is. If it holds the pull request, Mimo can fix things in it. If it holds something else, Mimo can only talk about the changes. Check out the branch first if you want it to change them.
- Fixes stay uncommitted, like everything else Mimo does.
- Reloading the page brings back the last review of a project: the parts you have seen, your comments and the conversation. It is in `.data/reviews`, with the code it is about, until you throw it out of the drawers or start another one. Comments that were in line wait for **Continue**.
- Mimo goes on when the page reloads or closes: a review for half an hour, anything else for a minute. After that it stops. **Stop** stops it right away.
- A large pull request takes a lot of reading, and that is billed like any other request.

It expects a project that uses Git, Vite and Vitest. For other tools, add an `atelier.json` to the project that says how to start the app and how to get a Vitest or Jest report. The address of a test environment goes there too, as `site`:

```json
{ "name": "My app", "dev": "npx next dev -p {port}", "test": "npx jest --json --outputFile={report}" }
```

If the app is already running and the tool refuses to start it twice, Mimo uses the one that runs.

**Safety.** Commands that do more than look only run after your yes, unless a skill of the project allows them or you [let Mimo do everything](#without-being-asked). An approved command can do whatever you can do on this machine, also outside the project and on the web, so read it first. Without that setting, it only works on sites you agreed to in the browser, and Claude’s other tools stay inside the project. For a review, the app itself runs git and the GitHub CLI: it only reads the pull request. Finishing it is done by Claude, with commands you are asked about like any other. It only works in folders you opened yourself, and your whole home folder is not one of them. Changes stay uncommitted so you can check them first. Running the tests or the app does run the project's own code, with the changes in it, so only point it at projects you trust. The server answers only to pages opened on this same machine; it is not made to be put online.

## The voice

Your voice never leaves your machine; only the text goes to Claude. While the microphone is on, that means everything you say close to it, also when you were talking to someone else, and every message is a request that is billed. Press the microphone again to switch it off. The models run inside the server, through [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx):

- **Listening:** NVIDIA Parakeet TDT 0.6b v3, 25 European languages (CC-BY-4.0)
- **Talking:** Supertonic 3, 31 languages (MIT)
- **Noticing that you speak:** Silero VAD

**Only you, up close.** The first time you use a microphone, Mimo asks you to say “Hi Mimo, can you hear me?”. Until you do, it leaves everything it hears alone. From then on it knows how loud you are close to that microphone, and ignores voices that are a good deal softer: a television, or a colleague further away. They do not start a message, do not keep yours going, and are left out of what goes to Claude. The bars next to the microphone only move for you. Mimo remembers this in your browser and keeps adjusting to you. If it misses you or hears others, such as after you moved to another spot, choose **Settings** and then **Learn my voice again**. It goes by loudness, not by whose voice it is, so someone right beside you is heard as well.

Between messages only the last few seconds of sound are kept, in memory. Coughs, keys and a bare "hm" are ignored, and so is Mimo's own voice coming back through the speakers. If you pause to think and go on before Mimo has started, both halves count as one request. While there is something you typed in the input, speech is ignored. While you are writing a comment, what you say goes into that comment, and is not sent until you place it.

The microphone is still on the next time you open the page. Some browsers want one click first; Mimo asks for it.

Mimo's voice and pace, and how long a pause ends your message, are in `shared/voice.ts`. How much softer someone has to be is at the top of `server/utils/nearby.ts`. The interface is in Dutch or English, after your browser. Mimo answers in the language you speak.

## With your hands

Press the hand next to the microphone, allow the camera, and put up a finger. A small mirror at the bottom left shows what the camera sees. Press it for this list:

| Do this | And |
| --- | --- |
| Put up a finger | you point at something on the page |
| Pinch thumb and finger | you click. On a line of code, that starts a comment |
| Pinch and move | you scroll, or move a panel by its title |
| Pinch with both hands and pull | you zoom in on code and pictures. Other panels become large, or small again |
| Hold up a thumb | you place the comment you are writing, or tick off the part you are reading |
| Raise an open hand | Mimo stops what it is doing |

With the microphone on as well, you can go through a review without touching anything: point at a line, pinch, say what should be different, hold up a thumb.

- What you pointed at stays put while your fingers close, and a button forgives a hand that drifts. Small buttons are larger while the camera is on.
- A hand does nothing until it has pointed, so you can move freely while you talk, and your other hand can rest in view. A thumb and an open hand only count when you hold them up for a second, and a ring shows how far you are.
- The camera is off until you press the button, also when it was on last time.
- The pictures go to a worker in your browser and nowhere else, and nothing is recorded. Hands are recognized with [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer) (Apache-2.0). Its version is fixed on purpose: from some later version on, the package sends usage statistics to Google.
- The running app in a live preview is a page of its own, so hands cannot reach into it.
- It needs a screen of at least 1024 pixels wide, a camera, and a browser with WebGL.

How long a sign takes and how close a pinch has to be are at the top of `composables/gestures/HandControl.ts`.

## Connect another backend

Implement `CompanionBackend` from `shared/companion.ts` and choose it in `connect()` in `composables/companion/useCompanion.ts`:

```ts
async function* respond(request, signal) {
  yield { type: 'state', state: 'THINKING' }
  // ...call your model or agent...
  yield { type: 'say', text: 'Here is the diff.' }
  yield { type: 'present', artifact }
}
```

## Add a tool

Mimo says what has to happen, and the project knows how. So first see whether a skill in the project will do. A tool is for what has to appear on stage, or for what only Mimo knows, such as your comments.

1. Write it in a file of its own in `server/tools/`, with `defineTool`. It has a name, a description for Claude, what Mimo says while it is busy, its input, and what it does. Everything it needs is in the job it gets.
2. Add it to the tools of Mimo in `server/agents/mimo.ts`.

`server/tools/show-changes.ts` is a short one to start from. Nothing in there may be about one platform. `tests/tools.test.ts` tries the tools on a real folder, the way Claude would use them.

## Add an artifact type

1. Describe its data in `shared/artifact.ts`.
2. Write its panel in `components/artifacts/` and register it in `ArtifactPresentation.vue`.
3. Give it a drawer in `composables/mascot/look.ts`, a prop in `composables/mascot/props.ts`, an act in `composables/artifacts/choreography.ts`, and a size in `composables/artifacts/layout.ts`.

TypeScript points out any step you miss.
