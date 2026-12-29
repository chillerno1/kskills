# kskills

Public MIT collection of Agent Skills (`vid/`, `film/`, `resolve-oss-issue/`, and the `pstack/` Claude Code port).

## Conventions

- Keep each skill self-contained under `<skill>/SKILL.md` with `name` and `description` frontmatter; set `disable-model-invocation: true` on manual/heavy workflows.
- Reference helper scripts relative to the skill directory (`<skill>/scripts/...`) with no machine-specific paths.
- Keep `LICENSE` plain MIT (byte-for-byte standard text so GitHub licence detection stays intact).

## Public safety & verification

- This repository is public: never commit private hostnames, IP addresses, API keys, client/org/person names, or internal-only skill references.
- Syntax-check modified JS/MJS scripts with `node --check <file>` before committing.
- Commit with a GitHub noreply author email (`@users.noreply.github.com`).
