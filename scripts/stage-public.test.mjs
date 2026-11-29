import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { stagePublic } from "./stage-public.mjs"

const published = (body = "", flags = "publish: true\nvisibility: public") =>
  `---\ntitle: Test\ntags: []\naliases: []\n${flags}\n---\n${body}\n`

function fixture(t) {
  const directory = fs.mkdtempSync(path.resolve(".staging-test-"))
  const source = path.join(directory, "vault")
  const output = path.join(directory, "staged")
  fs.mkdirSync(source)
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const write = (file, content) => {
    const target = path.join(source, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  write("index.md", published())
  return { source, output, write, stage: () => stagePublic(source, output) }
}

test("publishes only exact public opt-ins from approved note locations", (t) => {
  const f = fixture(t)
  f.write("Maps/Map.md", published())
  f.write("Concepts/Concept.md", published())
  f.write("Sources/Source.md", published())
  for (const [name, flags] of [
    ["private", "publish: true\nvisibility: private"],
    ["unpublished", "publish: false\nvisibility: public"],
    ["missing", "publish: true"],
    ["string", 'publish: "true"\nvisibility: public'],
  ])
    f.write(`Concepts/${name}.md`, published("SECRET", flags))
  for (const file of [
    "Templates/Template.md",
    ".obsidian/settings.md",
    ".github/workflows/test.md",
    "scripts/script.md",
    "Other.md",
    "Sources/private/Secret.md",
    "Concepts/.hidden.md",
    "Sources/capture.txt",
    "Sources/capture.vtt",
    "Sources/capture.srt",
  ])
    f.write(file, published("SECRET"))
  assert.deepEqual(f.stage(), { notes: 4, attachments: 0 })
  assert.deepEqual(fs.readdirSync(f.output).sort(), ["Concepts", "Maps", "Sources", "index.md"])
  assert.deepEqual(fs.readdirSync(path.join(f.output, "Concepts")), ["Concept.md"])
  assert.deepEqual(fs.readdirSync(path.join(f.output, "Sources")), ["Source.md"])
})

test("copies referenced safe attachments, never unreferenced or private-note assets", (t) => {
  const f = fixture(t)
  f.write(
    "index.md",
    published(
      "![[Attachments/a.png|caption]]\n![b](Attachments/b%20image.jpg)\n![c][pic]\n\n[pic]: Attachments/c.pdf\n\n![[unique.webp]]",
    ),
  )
  f.write("Concepts/Relative.md", published("![a](../Attachments/a.png)"))
  f.write(
    "Concepts/Private.md",
    published("![[Attachments/private.png]]", "publish: true\nvisibility: private"),
  )
  for (const file of [
    "a.png",
    "b image.jpg",
    "c.pdf",
    "unique.webp",
    "private.png",
    "raw.txt",
    "unused.png",
  ]) {
    f.write(`Attachments/${file}`, "asset")
  }
  assert.deepEqual(f.stage(), { notes: 2, attachments: 4 })
  assert.deepEqual(fs.readdirSync(path.join(f.output, "Attachments")).sort(), [
    "a.png",
    "b image.jpg",
    "c.pdf",
    "unique.webp",
  ])
})

test("accepts standard YAML delimiters and ignores empty or absent publication metadata", (t) => {
  const f = fixture(t)
  f.write("index.md", published().replaceAll("---", "---  ").replaceAll("\n", "\r\n"))
  f.write("Concepts/Empty.md", "---\n---\nNot published")
  f.write("Concepts/No-frontmatter.md", "# Not published")
  assert.deepEqual(f.stage(), { notes: 1, attachments: 0 })
})

test("accepts escaped wikilink aliases inside Markdown source tables", (t) => {
  const f = fixture(t)
  f.write("index.md", published("| Concept |\n| --- |\n| [[Concepts/Topic\\|Topic]] |"))
  f.write("Concepts/Topic.md", published("A linked concept."))
  assert.deepEqual(f.stage(), { notes: 2, attachments: 0 })
})

test("invalid, duplicate, or unclosed frontmatter fails without staging", async (t) => {
  for (const content of [
    "---\npublish: [\nvisibility: public\n---\n",
    "---\npublish: true\npublish: false\nvisibility: public\n---\n",
    "---\npublish: true\nvisibility: public\n",
    "---\n- public\n---\n",
  ])
    await t.test(content, (t) => {
      const f = fixture(t)
      f.write("Concepts/Bad.md", content)
      assert.throws(f.stage, /frontmatter/i)
      assert.equal(fs.existsSync(f.output), false)
    })
})

test("rejects escaping, encoded, active, transcript and hidden attachment references", async (t) => {
  for (const url of [
    "Attachments/../secret.png",
    "Attachments/%252e%252e/secret.png",
    "Attachments\\secret.png",
    "Attachments/raw.txt",
    "Attachments/raw.vtt",
    "Attachments/raw.srt",
    "Attachments/active.svg",
    "Attachments/page.html",
    "Attachments/.hidden.png",
    "Attachments/missing.png",
  ]) {
    await t.test(url, (t) => {
      const f = fixture(t)
      f.write("index.md", published(`![[${url}]]`))
      f.write("secret.png", "SECRET")
      assert.throws(f.stage)
      assert.equal(fs.existsSync(f.output), false)
    })
  }
})

test("rejects ambiguous Obsidian attachment basenames", (t) => {
  const f = fixture(t)
  f.write("index.md", published("![[same.png]]"))
  f.write("Attachments/a/same.png", "a")
  f.write("Attachments/b/same.png", "b")
  assert.throws(f.stage, /Ambiguous/)
})

test("requires a public index and separate, fresh staging directory", (t) => {
  const f = fixture(t)
  assert.throws(() => stagePublic(f.source, path.join(f.source, "stage")), /separate/)
  fs.mkdirSync(f.output)
  assert.throws(f.stage, /must not exist/)
  fs.rmdirSync(f.output)
  f.write("index.md", published("", "publish: false\nvisibility: public"))
  assert.throws(f.stage, /index.md/)
})

test("rejects symlinked content and attachments", async (t) => {
  for (const location of ["Concepts", "Attachments"])
    await t.test(location, (t) => {
      const f = fixture(t)
      const target = path.join(f.source, "outside")
      fs.mkdirSync(target)
      fs.writeFileSync(path.join(target, "secret.md"), published("SECRET"))
      fs.symlinkSync(
        target,
        path.join(f.source, location),
        process.platform === "win32" ? "junction" : "dir",
      )
      assert.throws(f.stage, /Symlink/)
    })
})
