import { spawn } from "node:child_process"
import { parseWordList, validateWords } from "@/lib/word-list"
import { loadLexicon, lookupDefinition } from "@/lib/lexicon"

/**
 * Teacher word-list import (E8). POST multipart `image` (a photo of a spelling list) or JSON { text }.
 * The photo is read by the local Tesseract OCR from memory: never written to disk, never sent anywhere, never logged.
 * Returns candidates classified as game word / dictionary word / needs a definition / rejected. Nothing is invented.
 * Without Tesseract (e.g. a hosted deploy) it answers 503 and the screen offers typing the list instead.
 */
export const runtime = "nodejs"

const MAX_IMAGE = 4_000_000
const TYPES = new Set(["image/png", "image/jpeg", "image/webp"])
const OCR_TIMEOUT_MS = 15_000

function ocr(image: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn("tesseract", ["stdin", "stdout", "-l", "eng", "--psm", "6"], { stdio: ["pipe", "pipe", "ignore"] })
    let out = ""
    const timer = setTimeout(() => {
      p.kill("SIGKILL")
      reject(new Error("OCR timed out"))
    }, OCR_TIMEOUT_MS)
    p.stdout.on("data", (d) => {
      out += d
      if (out.length > 20_000) p.kill("SIGKILL")
    })
    p.on("error", (e) => {
      clearTimeout(timer)
      reject(e)
    })
    p.on("close", (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(out)
      else reject(new Error(`tesseract exited ${code}`))
    })
    p.stdin.end(image)
  })
}

export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? ""
  let text: string
  let via: "ocr" | "text"
  try {
    if (type.startsWith("multipart/form-data")) {
      if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE + 10_000) return Response.json({ error: "Image too large (4 MB max)" }, { status: 413 })
      const form = await req.formData()
      const file = form.get("image")
      if (!(file instanceof Blob) || !TYPES.has(file.type)) return Response.json({ error: "Send a PNG, JPEG or WebP photo" }, { status: 400 })
      if (file.size > MAX_IMAGE) return Response.json({ error: "Image too large (4 MB max)" }, { status: 413 })
      try {
        text = await ocr(Buffer.from(await file.arrayBuffer()))
      } catch (e) {
        console.warn("[wordlist] OCR unavailable:", (e as Error).message)
        return Response.json({ error: "Photo reading isn't available here: type the words instead." }, { status: 503 })
      }
      via = "ocr"
    } else {
      const body = (await req.json()) as { text?: unknown }
      if (typeof body.text !== "string" || body.text.length > 4000) return Response.json({ error: "Expected { text } (4,000 characters max)" }, { status: 400 })
      text = body.text
      via = "text"
    }
  } catch {
    return Response.json({ error: "Could not read the request" }, { status: 400 })
  }
  const words = parseWordList(text)
  const lex = loadLexicon()
  return Response.json({ via, lexicon: lex ? lex.source : null, candidates: validateWords(words, lex ? lookupDefinition : null) })
}
