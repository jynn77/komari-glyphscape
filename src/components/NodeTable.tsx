import { memo } from "react"

import { PingCell, type OpenNode } from "@/components/CardPing"
import { Country, OsIcon, daysLeft, deployed, monthUsage } from "@/components/NodeCard"
import { Card } from "@/components/ui/card"
import type { Node } from "@/lib/api"
import { convert, remaining, type Rates } from "@/lib/cost"
import { bytes, cycle, FOREVER, money, osName, pct as formatPct, percent, rate, sinceSeen, uptime } from "@/lib/format"
import { cn } from "@/lib/utils"

// One compact grid for the heading and every row, so the columns line up. The
// order follows the dense server tables operators already know: state, system,
// node, then the live figures and the price. The narrowest widths still hold
// each column's usual value, and together they fit a 1024px laptop without a
// sideways scroll; wider screens simply give the node and figures more room.
// The name truncates on its own, so its column gives width back to latency,
// whose three probes and carrier labels need it.
const COLUMNS_PING = "grid grid-cols-[minmax(4.75rem,.75fr)_1.75rem_minmax(9rem,1.6fr)_repeat(3,minmax(4rem,.85fr))_minmax(5rem,1fr)_minmax(4.5rem,.9fr)_minmax(7.5rem,1.7fr)_minmax(5.5rem,1fr)] items-center gap-x-2.5"
const COLUMNS_NO_PING = "grid grid-cols-[minmax(4.75rem,.75fr)_1.75rem_minmax(9rem,1.6fr)_repeat(3,minmax(4rem,.85fr))_minmax(5rem,1fr)_minmax(4.5rem,.9fr)_minmax(5.5rem,1fr)] items-center gap-x-2.5"

/** A percentage over a thin bar: red past nine tenths, like the cards' meters. */
const Bar = memo(function Bar({ pct, foot }: { pct: number | null; foot?: string }) {
  if (pct === null) return <span className="text-muted-foreground">—</span>
  const hot = pct >= 90
  return (
    <div className="min-w-0">
      <div className={cn("tnum text-[13px] font-medium", hot && "text-hot")}>{formatPct(pct < 10 ? pct.toFixed(1) : pct.toFixed(0))}</div>
      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", hot ? "bg-hot" : "bg-foreground/80")} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
      </div>
      {foot && <div className="tnum mt-1 truncate text-[11px] text-muted-foreground">{foot}</div>}
    </div>
  )
})

/**
 * The nodes as one row each, for a long list where cards make the eye travel.
 * Every column is a figure the cards carry -- state and uptime, the system's
 * logo, who and where, CPU, memory, disk, traffic, live speed, latency and what
 * it costs -- so the two views read alike, only denser.
 */
export function NodeTable({ nodes, price, ping = true, rates, primary, onOpen }: {
  nodes: Node[]
  price: boolean
  ping?: boolean
  rates: Rates
  primary: "CNY" | "USD"
  onOpen: OpenNode
}) {
  const columns = ping ? COLUMNS_PING : COLUMNS_NO_PING
  return (
    <Card className="flex-col overflow-x-auto bg-card">
      <div className={ping ? "min-w-[58rem]" : "min-w-[52rem]"}>
        <div className={cn(columns, "border-b px-4 py-2.5 text-xs text-muted-foreground")}>
          <span>状态</span>
          <span className="text-center">系统</span>
          <span>节点</span>
          <span>CPU</span>
          <span>内存</span>
          <span>硬盘</span>
          <span>流量</span>
          <span>速率</span>
          {ping && <span>延迟</span>}
          <span>{price ? "价格 · 剩余" : "到期"}</span>
        </div>
        {nodes.map((n) => (
          <Row key={n.id} n={n} price={price} ping={ping} rates={rates} primary={primary} onOpen={onOpen} />
        ))}
      </div>
    </Card>
  )
}

/**
 * One node's row. Memoised like the cards: handed the node object a push left
 * unchanged, and the one onOpen for every row, it is skipped outright.
 */
const Row = memo(function Row({ n, price, ping, rates, primary, onOpen }: {
  n: Node
  price: boolean
  ping: boolean
  rates: Rates
  primary: "CNY" | "USD"
  onOpen: OpenNode
}) {
  const pick = (both: { cny: number; usd: number }) => (primary === "CNY" ? money(both.cny, "CNY") : money(both.usd, "USD"))
  const m = n.metrics
  const used = monthUsage(n)
  const days = daysLeft(n)
  const left = remaining(n, days)
  const worth = left === null ? null : convert(left, n.currency, rates)
  const code = n.currency.toUpperCase()
  const billed = n.price > 0 && code !== "CNY" && code !== "USD" ? convert(n.price, code, rates) : null
  const columns = ping ? COLUMNS_PING : COLUMNS_NO_PING
  return (
    <div
      role="button"
      // Where the page returns focus on coming back from this node's page.
      data-node={n.id}
      tabIndex={0}
      onClick={() => onOpen(n.id)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(n.id))}
      // Rows out of view are skipped by the browser on each push, held at
      // their last measured height (about a row's, 70px, until measured), as
      // the cards are. Focus is an inset ring as well as the tint, which alone
      // was too faint to follow from row to row.
      className={cn(
        columns,
        "cursor-pointer border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-secondary/50 focus-visible:bg-secondary/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
        "[content-visibility:auto] [contain-intrinsic-block-size:auto_70px]",
        !n.online && "text-muted-foreground",
      )}
    >
      <div className="tnum min-w-0 text-xs">
        <div className="flex items-center gap-1.5">
          <span className={cn("size-1.5 shrink-0 rounded-full", n.online ? "bg-online" : deployed(n) ? "bg-offline" : "bg-muted-foreground/40")} />
          {n.online ? "在线" : deployed(n) ? "离线" : "未接入"}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {n.online ? (m ? uptime(m.uptime) : "等待上报") : deployed(n) && sinceSeen(n) >= 60 ? `离线 ${uptime(sinceSeen(n))}` : ""}
        </div>
      </div>
      <div className="flex items-center justify-center" data-tip={n.os ? osName(n.os) : "系统未知"}>
        {n.os ? <OsIcon os={n.os} className="size-4" /> : <span className="text-xs text-muted-foreground">—</span>}
      </div>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <Country node={n} />
          <span className="truncate text-sm font-medium" data-tip={n.name} data-tip-overflow="">{n.name}</span>
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {n.public_remark || [n.group, n.virt !== "none" && n.virt, n.arch, n.cpu_cores ? `${n.cpu_cores} 核` : ""].filter(Boolean).join(" · ") || "等待首次上报"}
        </div>
      </div>
      <Bar pct={m ? m.cpu : null} foot={m ? m.load.map((x) => x.toFixed(2)).join(" ") : undefined} />
      <Bar pct={m ? percent(m.mem_used, m.mem_total) : null} foot={m ? bytes(m.mem_total) : undefined} />
      <Bar pct={m ? percent(m.disk_used, m.disk_total) : null} foot={m ? bytes(m.disk_total) : undefined} />
      <div className="min-w-0">
        {n.traffic_limit > 0 ? (
          <Bar pct={percent(used, n.traffic_limit)} foot={`${bytes(used)} / ${bytes(n.traffic_limit)}`} />
        ) : (
          <div className="tnum text-xs">
            {bytes(used)} <span className="text-muted-foreground">· {FOREVER}</span>
          </div>
        )}
      </div>
      <div className="tnum min-w-0 text-xs">
        <div className="truncate"><span className="text-rx">↓</span> {m ? rate(m.net_rx) : "—"}</div>
        <div className="mt-0.5 truncate"><span className="text-tx">↑</span> {m ? rate(m.net_tx) : "—"}</div>
      </div>
      {ping && <PingCell id={n.id} onOpen={onOpen} />}
      <div className="tnum min-w-0 text-xs">
        {price && (
          <div className="truncate" data-tip={billed ? `账单 ${money(n.price, code)}` : undefined}>
            {n.price > 0 ? (
              <>
                {billed ? `≈${pick(billed)}` : money(n.price, code)}
                <span className="text-muted-foreground"> / {cycle(n.billing_cycle)}</span>
              </>
            ) : (
              <span className="text-muted-foreground">免费</span>
            )}
          </div>
        )}
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {price && worth ? `剩余 ${pick(worth)} · ` : ""}
          <span className={days !== null && days < 0 ? "text-hot" : days !== null && days <= 7 ? "text-warn" : undefined}>
            {days === null ? "长期" : days < 0 ? `已过期 ${-days} 天` : days === 0 ? "今天到期" : `${days} 天到期`}
          </span>
        </div>
      </div>
    </div>
  )
})
