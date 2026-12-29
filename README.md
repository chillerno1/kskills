# kskills

Agent skills in the open Agent Skills format (`SKILL.md` plus `scripts/`).

| Skill | What it does |
|---|---|
| `vid/` | Narrated mp4 of three kinds: `explainer` (animated deck), `tutorial` (records a real web app live with a visible cursor), `marketing` (product spot). Written by an `opus` agent, voiced with xAI TTS, recorded with Playwright, muxed with ffmpeg |
| `film/` | Interactive 3D explainer or lesson film in one self-contained HTML file (three.js, procedural geometry, generative WebAudio score). One sub-agent per scene from a shared brief, assembled and verified across every beat, input and transition |
| `resolve-oss-issue/` | Work a GitHub issue end to end: check it is not already known or fixed, turn its asks into an acceptance list, reproduce or match existing behaviour, test first, verify, open the PR |
| `pstack/` | Claude Code port of [cursor/plugins/pstack](https://github.com/cursor/plugins/tree/main/pstack) (MIT, by Lauren Tan). See `pstack/README.md` |

## Install

```bash
git clone https://github.com/chillerno1/kskills.git ~/Projects/kskills
for s in vid film resolve-oss-issue; do ln -s ~/Projects/kskills/$s ~/.claude/skills/$s; done
```

`vid` needs a one-off `npm i && npx playwright install chromium-headless-shell` in `vid/scripts/`, plus `ffmpeg` and an `XAI_API_KEY`. I use xAI for text-to-speech; to use another provider, swap `tts()` in `vid/scripts/lib.mjs`. `film` needs a one-off `npm i && npx playwright install chromium` in `film/scripts/`. pstack install is in `pstack/README.md`.

## Licence

MIT, see `LICENSE`. `pstack/` keeps its own MIT licence.
