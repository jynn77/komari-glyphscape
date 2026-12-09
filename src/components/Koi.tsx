import { useEffect, useRef } from "react"

import { startKoi } from "@/lib/koi"

/**
 * The life-like koi at the head of the page, the third scene beside the pond
 * and the realm. Mounted once, above the routes, so the fish carry on as the
 * visitor moves between the list and a node. Purely decoration: hidden from
 * assistive technology, and it takes no pointer events itself.
 */
export function Koi({ hidden = false, follow = false, hideKoi = false }: { hidden?: boolean; follow?: boolean; hideKoi?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  // Restart when the host toggle changes so the chase behaviour (and the
  // narrow-screen fishless water) takes effect live.
  useEffect(() => startKoi(canvas.current!, follow, hideKoi), [follow, hideKoi])
  return <canvas ref={canvas} className="koi" aria-hidden hidden={hidden} />
}
