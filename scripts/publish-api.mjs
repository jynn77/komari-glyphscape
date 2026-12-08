// Push the local HEAD to GitHub over the Git Data API (plain git push is blocked
// by the machine's schannel/proxy setup), then publish a Release with the packed
// ZIP as its only asset. Temporary tool: deleted once the releases are out.
//
//   node publish-api.mjs <owner/repo> <zip-file>
//
// Run from the project root; everything else is read from there.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const [slug, zipName] = process.argv.slice(2)
if (!slug || !zipName) throw new Error("usage: publish-api.mjs <owner/repo> <zip-file>")
const [OWNER, REPO] = slug.split("/")
const root = process.cwd()

const token = (() => {
  for (const line of readFileSync(join(homedir(), ".git-credentials"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^https:\/\/[^:/]+:([^@]+)@github\.com\/?$/)
    if (m) return decodeURIComponent(m[1])
  }
  throw new Error("no github token in ~/.git-credentials")
})()

const gh = async (path, init = {}) => {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "publish-api",
      ...(init.headers ?? {}),
    },
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} -> ${res.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : {}
}

const manifest = JSON.parse(readFileSync(join(root, "komari-theme.json"), "utf8"))
const tag = `v${manifest.version}`
const message = execFileSync("git", ["log", "-1", "--pretty=%B"], { cwd: root, encoding: "utf8" }).trim()

// The remote may have moved, so the base is whatever main is now; only the
// commit's changed files are reapplied on top.
const ref = await gh(`/repos/${OWNER}/${REPO}/git/ref/heads/main`)
const baseSha = ref.object.sha
const base = await gh(`/repos/${OWNER}/${REPO}/git/commits/${baseSha}`)

const changed = execFileSync("git", ["diff-tree", "--no-commit-id", "--name-status", "-r", "HEAD"], { cwd: root, encoding: "utf8" })
  .split("\n")
  .map((l) => l.trim())
  .filter(Boolean)
  .map((l) => {
    const [status, ...rest] = l.split(/\s+/)
    return { status, path: rest.join(" ") }
  })

const entries = []
for (const { status, path } of changed) {
  if (status === "D") {
    entries.push({ path, mode: "100644", type: "blob", sha: null })
    continue
  }
  const content = readFileSync(join(root, path))
  const blob = await gh(`/repos/${OWNER}/${REPO}/git/blobs`, {
    method: "POST",
    body: JSON.stringify({ content: content.toString("base64"), encoding: "base64" }),
  })
  entries.push({ path, mode: "100644", type: "blob", sha: blob.sha })
}

const tree = await gh(`/repos/${OWNER}/${REPO}/git/trees`, {
  method: "POST",
  body: JSON.stringify({ base_tree: base.tree.sha, tree: entries }),
})
const commit = await gh(`/repos/${OWNER}/${REPO}/git/commits`, {
  method: "POST",
  body: JSON.stringify({ message, tree: tree.sha, parents: [baseSha] }),
})
await gh(`/repos/${OWNER}/${REPO}/git/refs/heads/main`, {
  method: "PATCH",
  body: JSON.stringify({ sha: commit.sha, force: false }),
})
console.log(`${REPO}: pushed ${commit.sha.slice(0, 7)} (${changed.length} files)`)

let release = null
try {
  release = await gh(`/repos/${OWNER}/${REPO}/releases/tags/${tag}`)
} catch {
  release = await gh(`/repos/${OWNER}/${REPO}/releases`, {
    method: "POST",
    body: JSON.stringify({
      tag_name: tag,
      target_commitish: "main",
      name: `${tag} · ${manifest.name?.["zh-CN"] ?? REPO}`,
      body: message.split("\n")[0],
    }),
  })
  console.log(`${REPO}: release ${tag} created`)
}

for (const asset of release.assets ?? []) {
  await gh(`/repos/${OWNER}/${REPO}/releases/assets/${asset.id}`, { method: "DELETE" })
}

const zip = readFileSync(join(root, zipName))
const upload = await fetch(`https://uploads.github.com/repos/${OWNER}/${REPO}/releases/${release.id}/assets?name=${zipName}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/zip", "User-Agent": "publish-api" },
  body: zip,
})
if (!upload.ok) throw new Error(`asset upload -> ${upload.status} ${(await upload.text()).slice(0, 300)}`)
const asset = await upload.json()
console.log(`${REPO}: ${asset.name} ${(asset.size / 1048576).toFixed(2)} MiB -> ${release.html_url}`)
