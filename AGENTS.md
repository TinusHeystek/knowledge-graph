# Renderer only

This repository renders the public `TinusHeystek/obsidian-vault-public` vault
with Quartz. Source content is read-only and belongs in that separate repository.
Never access a private vault, Research, or ingest research here.

Stage only explicitly public, published Markdown and safe referenced attachments
using `scripts/stage-public.mjs`. Never point Quartz at an unstaged vault or
publish upstream `docs/`. Do not add credentials; the public source needs none.
Keep the upstream MIT license and `upstream` remote.

Validate changes with `node --test scripts/stage-public.test.mjs`, Quartz plugin
installation, type/style checks, and a build of staged public content.
