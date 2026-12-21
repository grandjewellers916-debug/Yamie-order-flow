// V1.11.11 Nightly automatic backup: every 5 minutes from 10:30 pm to 2:25 am India time until tonight's snapshot is complete
import { getStore } from "@netlify/blobs"
import type { Config } from "@netlify/functions"
import { autoStep } from "../lib/autobk.mts"

export default async () => {
  const src = getStore({ name: "yamie-price-check", consistency: "strong" })
  const dst = getStore({ name: "yamie-price-check-autobk", consistency: "strong" })
  try { const r = await autoStep(src, dst, { budgetMs: 20000 }); console.log("autobk", JSON.stringify(r)) }
  catch (e: any) { console.log("autobk failed", e?.message || e) }
}
export const config: Config = { schedule: "*/5 17-20 * * *" }
