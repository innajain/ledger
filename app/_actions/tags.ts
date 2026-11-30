'use server'

import { revalidatePath } from 'next/cache'
import { get_current_user_id } from './auth'
import { ActionResult, err } from './_result'
import {
  create_transaction_tag_core,
  update_transaction_tag_core,
  delete_transaction_tag_core,
  remove_transactions_from_tag_core,
} from '@/app/_core/tags_core'

function revalidate_tags(id?: string) {
  revalidatePath('/tags')
  if (id) revalidatePath(`/tags/${id}`)
  revalidatePath('/transactions')
}

export async function create_transaction_tag(input: {
  name: string
  description?: string | null | undefined
}): Promise<ActionResult<{ id: string; name: string }>> {
  const user_id = await get_current_user_id()
  if (!user_id) return err('UNAUTHORIZED', 'You must be logged in to create tags')
  const res = await create_transaction_tag_core(user_id, input)
  if (res.success) revalidate_tags()
  return res
}

export async function update_transaction_tag(
  id: string,
  input: { name?: string | undefined; description?: string | null | undefined },
): Promise<ActionResult<{ id: string; name: string }>> {
  const user_id = await get_current_user_id()
  if (!user_id) return err('UNAUTHORIZED', 'You must be logged in to edit tags')
  const res = await update_transaction_tag_core(user_id, id, input)
  if (res.success) revalidate_tags(id)
  return res
}

export async function delete_transaction_tag(id: string): Promise<ActionResult<{ member_count: number }>> {
  const user_id = await get_current_user_id()
  if (!user_id) return err('UNAUTHORIZED', 'You must be logged in to delete tags')
  const res = await delete_transaction_tag_core(user_id, id)
  if (res.success) revalidate_tags(id)
  return res
}

export async function remove_transactions_from_tag(tag_id: string, transaction_ids: string[]): Promise<ActionResult<{ removed: number }>> {
  const user_id = await get_current_user_id()
  if (!user_id) return err('UNAUTHORIZED', 'You must be logged in')
  const res = await remove_transactions_from_tag_core(user_id, tag_id, transaction_ids)
  if (res.success) revalidate_tags(tag_id)
  return res
}
