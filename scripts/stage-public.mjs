import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseDocument } from "yaml"
import { unified } from "unified"
import remarkParse from "remark-parse"
import { visit } from "unist-util-visit"

const noteFolders = ["Maps", "Concepts", "Sources"]
const blockedParts = new Set(["templates", "private", "scripts"])
const assetExtensions = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".ico",
  ".pdf",
  ".mp3",
  ".m4a",
  ".ogg",
  ".wav",
  ".mp4",
  ".webm",
])
const permittedPath = (relative) =>
  relative
    .split(/[\\/]/)
    .every((part) => !part.startsWith(".") && !blockedParts.has(part.toLowerCase()))
const inside = (parent, child) => {
  const relative = path.relative(parent, child)
  return (
    relative !== "" &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  )
}

function assertRegularPath(root, relative) {
  let current = root
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part)
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`Symlink is forbidden: ${relative}`)
  }
  if (!fs.statSync(current).isFile()) throw new Error(`Not a regular file: ${relative}`)
}

function walk(root, relative) {
  const directory = path.join(root, relative)
  if (!fs.existsSync(directory)) return []
  if (fs.lstatSync(directory).isSymbolicLink()) throw new Error(`Symlink is forbidden: ${relative}`)
  const files = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(relative, entry.name)
    if (!permittedPath(child)) continue
    if (entry.isSymbolicLink()) throw new Error(`Symlink is forbidden: ${child}`)
    if (entry.isDirectory()) files.push(...walk(root, child))
    else if (entry.isFile()) files.push(child)
    else throw new Error(`Not a regular file: ${child}`)
  }
  return files
}

function frontmatter(text, filename) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")
  const opening = /^---[ \t]*\n/.exec(normalized)
  if (!opening) return null
  const remainder = normalized.slice(opening[0].length)
  const closing = /^---[ \t]*$/m.exec(remainder)
  if (!closing) throw new Error(`Unclosed frontmatter: ${filename}`)
  const document = parseDocument(remainder.slice(0, closing.index), { uniqueKeys: true })
  if (document.errors.length || document.warnings.length) {
    throw new Error(
      `Invalid frontmatter: ${filename}: ${[...document.errors, ...document.warnings].join("; ")}`,
    )
  }
  const metadata = document.contents === null ? {} : document.toJS({ maxAliasCount: 0 })
  if (!metadata || Array.isArray(metadata) || typeof metadata !== "object") {
    throw new Error(`Frontmatter must be a mapping: ${filename}`)
  }
  return { metadata, body: remainder.slice(closing.index + closing[0].length) }
}

function references(body) {
  const links = []
  visit(unified().use(remarkParse).parse(body), (node) => {
    if (["link", "image", "definition"].includes(node.type))
      links.push({ url: node.url, wiki: false })
  })
  for (const match of body.matchAll(/!?\[\[([^\]\n]+)\]\]/g)) {
    links.push({ url: match[1].replaceAll("\\|", "|").split("|")[0], wiki: true })
  }
  return links
}

function resolveAttachment(root, note, reference, allAssets) {
  let url = reference.url.trim()
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return null
  url = decodeURIComponent(url.split(/[?#]/)[0])
  if (!url) return null
  if (/[\\\0]/.test(url) || /%[0-9a-f]{2}/i.test(url)) {
    throw new Error(`Unsafe reference in ${note}: ${reference.url}`)
  }
  const relative = url.replace(/^\/+/, "")
  const candidates = relative.startsWith("Attachments/")
    ? [path.resolve(root, relative)]
    : [path.resolve(root, path.dirname(note), url)]
  if (reference.wiki && !url.includes("/")) {
    candidates.push(
      ...allAssets
        .filter((asset) => path.basename(asset) === url)
        .map((asset) => path.join(root, asset)),
    )
  }
  const attachmentsRoot = path.join(root, "Attachments")
  const matches = [...new Set(candidates)].filter((candidate) => inside(attachmentsRoot, candidate))
  if (!matches.length) {
    if (/(?:^|\/)Attachments(?:\/|$)/i.test(url)) {
      throw new Error(`Attachment escapes Attachments: ${reference.url}`)
    }
    return null
  }
  if (matches.length !== 1) throw new Error(`Ambiguous attachment in ${note}: ${url}`)
  const attachment = path.relative(root, matches[0])
  if (!permittedPath(attachment) || !assetExtensions.has(path.extname(attachment).toLowerCase())) {
    throw new Error(`Unsafe attachment in ${note}: ${url}`)
  }
  assertRegularPath(root, attachment)
  return attachment
}

export function stagePublic(source, destination) {
  const root = path.resolve(source)
  const output = path.resolve(destination)
  if (root === output || inside(root, output) || inside(output, root)) {
    throw new Error("Source and destination must be separate, non-overlapping directories")
  }
  if (fs.lstatSync(root).isSymbolicLink() || fs.realpathSync(root) !== root) {
    throw new Error("Source must not use symlinks")
  }
  const parent = path.dirname(output)
  if (fs.realpathSync(parent) !== parent || fs.existsSync(output)) {
    throw new Error("Destination parent must be real and destination must not exist")
  }
  const candidates = [
    ...(fs.existsSync(path.join(root, "index.md")) ? ["index.md"] : []),
    ...noteFolders.flatMap((folder) => walk(root, folder)),
  ].filter((file) => file.endsWith(".md"))
  const notes = new Map()
  for (const file of candidates) {
    assertRegularPath(root, file)
    const text = fs.readFileSync(path.join(root, file), "utf8")
    const parsed = frontmatter(text, file)
    if (parsed?.metadata.publish === true && parsed.metadata.visibility === "public") {
      notes.set(file, { text, body: parsed.body })
    }
  }
  if (!notes.has("index.md")) throw new Error("A public, publish:true root index.md is required")
  const allAssets = walk(root, "Attachments")
  const assets = new Set()
  for (const [file, { body }] of notes) {
    for (const reference of references(body)) {
      const attachment = resolveAttachment(root, file, reference, allAssets)
      if (attachment) assets.add(attachment)
    }
  }
  fs.mkdirSync(output)
  for (const file of [...notes.keys(), ...assets]) {
    const target = path.join(output, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(root, file), target, fs.constants.COPYFILE_EXCL)
  }
  return { notes: notes.size, attachments: assets.size }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 4)
    throw new Error("Usage: node scripts/stage-public.mjs SOURCE DESTINATION")
  console.log(JSON.stringify(stagePublic(process.argv[2], process.argv[3])))
}
