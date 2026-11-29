# Knowledge Graph

Public site: <https://TinusHeystek.github.io/knowledge-graph/>

This is an isolated **renderer**, based on official
[Quartz v5.3.1](https://github.com/jackyzha0/quartz/releases/tag/v5.3.1)
(`5a740b3ae06569c5d67a911fcd58cb1353db8110`).
The upstream MIT license remains in `LICENSE.txt`; the local `upstream` remote
tracks `https://github.com/jackyzha0/quartz.git`.

## Content boundary

The only content source is the public
[`TinusHeystek/obsidian-vault-public`](https://github.com/TinusHeystek/obsidian-vault-public)
repository. It is checked out read-only into `.source-vault`, then copied into
the separate `staged-content` directory. No private vault or Research checkout
is used. `content/` and upstream `docs/` are never built by the deployment.

Staging requires a public root `index.md`. Only that file and Markdown under
`Maps/`, `Concepts/`, and `Sources/` with YAML boolean `publish: true` and
`visibility: public` are eligible. Missing flags or quoted `"true"` do not opt in.
Malformed frontmatter in eligible locations fails the build, including in
unpublished notes. Hidden paths, `Templates`, `private`, and `scripts` are
excluded. Raw transcripts (`.txt`, `.vtt`, `.srt`) are never staged.

Only referenced attachments under `Attachments/` are copied, using a conservative
extension allowlist: raster images, PDF, and common audio/video formats. Markdown
links/images (including reference definitions), Obsidian wikilinks/embeds,
vault-root `Attachments/...`, and note-relative paths are supported. Unique
attachment basenames in wikilinks are supported; ambiguous basenames fail.
HTML/CSS-only asset references are not staged. HTML, SVG, executables, symlinks,
hidden paths, missing attachments, and escaping/ambiguous asset paths fail closed.
Attachment contents are not classified: review every referenced asset before
marking its referring note public.

Quartz additionally enables its explicit-publish filter and
`publishAssets: referenced`. Standard Obsidian Markdown, wikilinks, search,
graph, and backlinks use the default Quartz plugins. Analytics are disabled.

## Build and deploy

Use Node 24 and the committed npm lockfile:

```powershell
npm ci
node --test scripts\stage-public.test.mjs
node scripts\stage-public.mjs .source-vault staged-content
npx quartz plugin install
npx quartz build -d staged-content
```

Staging requires a fresh destination outside the source checkout. Do not build
directly from an unstaged vault. `public/` is generated output. Remove the
generated `staged-content/` after local builds; do not commit it or add it to
`.gitignore` (Quartz respects Git ignore patterns when discovering content).

The `deploy.yml` workflow is manual/dispatch-only. Supply `vault_sha` as the
exact 40-character public-source commit, or leave it empty to resolve public
`main`. The resolved source SHA is recorded in the workflow summary. Deployment
uses GitHub Pages Actions artifacts with no paid service or source-read secret.

After a public-vault push, its separate workflow may dispatch this workflow using
a **user-supplied dedicated Actions-write token**, passing
`inputs[vault_sha]` as the exact source commit. That token belongs only in the
source repository's Actions secrets, never here or in a file. No credential is
generated, copied from `gh`, or reused by this project. A dispatch example:

```text
POST /repos/TinusHeystek/knowledge-graph/actions/workflows/deploy.yml/dispatches
{"ref":"main","inputs":{"vault_sha":"<40-character-public-source-commit>"}}
```

Pages must use `build_type: workflow`. The deployment environment is
`github-pages`; production publishes only the staged source, not a local fixture.

## Upstream

> “[One] who works with the door open gets all kinds of interruptions, but [they] also occasionally gets clues as to what the world is and what might be important.” — Richard Hamming

Quartz is a set of tools that helps you publish your [digital garden](https://jzhao.xyz/posts/networked-thought) and notes as a website for free.

🔗 Read the documentation and get started: https://quartz.jzhao.xyz/

[Join the Discord Community](https://discord.gg/cRFFHYye7t)

## Sponsors

<p align="center">
  <a href="https://github.com/sponsors/jackyzha0">
    <img src="https://cdn.jsdelivr.net/gh/jackyzha0/jackyzha0/sponsorkit/sponsors.svg" />
  </a>
</p>
