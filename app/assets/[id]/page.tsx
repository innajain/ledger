import { cache } from 'react'
import { prisma } from '@/lib/prisma'
import { get_current_user, is_current_user_admin } from '@/app/_actions/auth'
import { get_price_for_asset } from '@/app/_utils/price_fetcher'
import { asset_type, Prisma } from '@/generated/prisma/client'
import ClientPage from './ClientPage'
import { build_asset_line_items, fetch_asset_transactions } from './asset_line_items'
import { get_more_asset_line_items } from './more_line_items'
import { LINE_ITEMS_PAGE } from '@/app/_utils/line_item_paging'
import { calculate_xirr } from '@/app/_utils/xirr_calculator'
import { compute_value_timeseries, read_ledger_version, reconcile_timeseries_tail } from '@/app/_utils/value_timeseries'
import { compute_current_value } from '@/app/_utils/compute_current_value'
import { LoggedOutNotice } from '@/app/_components/LoggedOutNotice'
import { NotFound } from '@/app/_components/NotFound'

type Props = { params: Promise<{ id: string }> }

// react.cache so generateMetadata and the page share one fetch per request.
const get_asset_row = cache((id: string) => prisma.asset.findUnique({ where: { id }, include: { parent: true, children: true } }))

export async function generateMetadata({ params }: Props) {
  const id = (await params).id
  const asset = await get_asset_row(id)
  return { title: asset?.name ?? 'Asset' }
}

async function Page({ params }: Props) {
  const id = (await params).id
  const user = await get_current_user()
  if (!user) {
    return <LoggedOutNotice title="Assets" />
  }
  // One pass over the ledger: the transactions touching this asset carry every line
  // item the page needs, so the asset row itself stays slim and nothing is fetched twice.
  // The price fetch depends only on the asset row, so it chains off that promise and
  // overlaps the ledger query instead of running after it.
  const assetPromise = get_asset_row(id)
  const ledger_version = await read_ledger_version(user.id)
  const [isAdmin, asset, rawTransactions, priceResp] = await Promise.all([
    is_current_user_admin(),
    assetPromise,
    fetch_asset_transactions(user.id, id),
    assetPromise.then(a => (a ? get_price_for_asset(a.type, a.ticker ?? null) : null)),
  ])

  if (!asset) {
    return <NotFound title="Asset not found" backHref="/assets" backLabel="Back to assets" />
  }

  const priceDecimal = priceResp ? new Prisma.Decimal(priceResp.price) : null
  // Normalisation, the account/allocation split, FIFO and the line-item rows are shared
  // with the "Show more" action (asset_line_items.ts).
  const { transactions, normalizedById, real_line_items, allocation_line_items, current_investment, line_items } = build_asset_line_items(
    asset,
    rawTransactions,
    priceDecimal,
  )

  let asset_total = new Prisma.Decimal(0)
  let book_total = new Prisma.Decimal(0)
  const acc_map: Record<string, { accounting_head_id: string; account_name: string; total_qty: Prisma.Decimal; total_book: Prisma.Decimal }> = {}
  for (const li of real_line_items) {
    const n = normalizedById.get(li.id)!
    const aid = li.accounting_head.id
    if (!acc_map[aid])
      acc_map[aid] = {
        accounting_head_id: aid,
        account_name: li.accounting_head.name,
        total_qty: new Prisma.Decimal(0),
        total_book: new Prisma.Decimal(0),
      }
    acc_map[aid].total_qty = acc_map[aid].total_qty.add(n.quantity!)
    acc_map[aid].total_book = acc_map[aid].total_book.add(n.txn_value!)
  }

  const breakdown: { accounting_head_id: string; account_name: string; quantity: number; txn_value: number | null; current_value: number }[] = []
  for (const entry of Object.values(acc_map)) {
    book_total = book_total.add(entry.total_book)
    if (entry.total_qty.equals(0)) continue
    const current_value = compute_current_value(asset.type, entry.total_qty, priceDecimal, entry.total_book)
    asset_total = asset_total.add(current_value)
    breakdown.push({
      accounting_head_id: entry.accounting_head_id,
      account_name: entry.account_name,
      quantity: entry.total_qty.toNumber(),
      txn_value: entry.total_book.toNumber(),
      current_value: current_value.toNumber(),
    })
  }

  const alloc_map: Record<string, { allocation_id: string; allocation_name: string; total_qty: Prisma.Decimal; total_book: Prisma.Decimal }> = {}
  for (const li of allocation_line_items) {
    const n = normalizedById.get(li.id)!
    const aid = li.accounting_head.id
    if (!alloc_map[aid])
      alloc_map[aid] = {
        allocation_id: aid,
        allocation_name: li.accounting_head.name,
        total_qty: new Prisma.Decimal(0),
        total_book: new Prisma.Decimal(0),
      }
    alloc_map[aid].total_qty = alloc_map[aid].total_qty.add(n.quantity!)
    alloc_map[aid].total_book = alloc_map[aid].total_book.add(n.txn_value!)
  }

  const allocation_breakdown: {
    allocation_id: string
    allocation_name: string
    quantity: number
    txn_value: number | null
    current_value: number
  }[] = []
  for (const entry of Object.values(alloc_map)) {
    if (entry.total_qty.equals(0)) continue
    const current_value = compute_current_value(asset.type, entry.total_qty, priceDecimal, entry.total_book)
    allocation_breakdown.push({
      allocation_id: entry.allocation_id,
      allocation_name: entry.allocation_name,
      quantity: entry.total_qty.toNumber(),
      txn_value: asset.type === asset_type.rupees ? null : entry.total_book.toNumber(),
      current_value: current_value.toNumber(),
    })
  }

  let xirr_value: number | null = null
  if (asset.type !== asset_type.rupees && real_line_items.length > 0) {
    const cashflows = real_line_items.map(li => ({
      amount: -normalizedById.get(li.id)!.txn_value!.toNumber(),
      when: li.datetime ?? li.transaction.datetime,
    }))
    if (!asset_total.equals(0)) cashflows.push({ amount: asset_total.toNumber(), when: new Date() })
    xirr_value = calculate_xirr(cashflows)
  }

  const has_priced_asset = asset.type === 'mf' || asset.type === 'etf' || asset.type === 'shares'
  const value_timeseries = has_priced_asset
    ? await compute_value_timeseries(
        transactions,
        { kind: 'asset', asset_id: asset.id },
        [{ id: asset.id, type: asset.type, ticker: asset.ticker }],
        ledger_version,
      )
    : []

  reconcile_timeseries_tail(value_timeseries, asset_total.toNumber(), xirr_value)

  return (
    <ClientPage
      asset={{
        id: asset.id,
        name: asset.name,
        type: asset.type,
        ticker: asset.ticker,
        parent: asset.parent ? { id: asset.parent.id, name: asset.parent.name } : null,
        children: asset.children.map(c => ({ id: c.id, name: c.name })),
        total: asset_total.toNumber(),
        txn_value_total: asset.type === asset_type.rupees ? null : book_total.toNumber(),
        current_investment: asset.type === asset_type.rupees ? null : current_investment.toNumber(),
        price: priceDecimal ? priceDecimal.toNumber() : null,
        xirr: xirr_value,
        breakdown,
        allocation_breakdown,
        // One page with the HTML; the rest arrive through get_more_asset_line_items.
        line_items: line_items.slice(0, LINE_ITEMS_PAGE),
        line_item_count: line_items.length,
        value_timeseries,
      }}
      isAdmin={isAdmin}
      loadMoreLineItems={get_more_asset_line_items}
    />
  )
}

export default Page
