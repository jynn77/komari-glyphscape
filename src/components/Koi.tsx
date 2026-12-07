import { useEffect, useRef } from "react"

import { startKoi } from "@/lib/koi"

/**
 * The life-like koi at the head of the page, the third scene beside the pond
 * and the realm. Mounted once, above the routes, so the fish carry on as the
 * visitor moves between the list and a node. Purely decoration: hidden from
 * assistive technology, and it takes no pointer events itself.
 */
export function Koi({ hidden = false }: { hidden?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => startKoi(canvas.current!), [])
  return <canvas ref={canvas} className="koi" aria-hidden hidden={hidden} />
}
