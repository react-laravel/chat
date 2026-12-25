import type { ChatMessage, MessagePagination } from '../types'

function compareMessages(a: ChatMessage, b: ChatMessage) {
  return Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id
}

/** The API returns a contiguous page in descending (created_at, id) order. */
export function findMissingMessageIds(previous: ChatMessage[], page: MessagePagination): number[] {
  const newest = page.data[0]
  const oldest = page.data.at(-1)
  if (!newest || !oldest) {
    return page.current_page === 1 && !page.has_more ? previous.map(message => message.id) : []
  }

  const returnedIds = new Set(page.data.map(message => message.id))
  return previous
    .filter(
      message =>
        !returnedIds.has(message.id) &&
        (page.current_page === 1 || compareMessages(message, newest) <= 0) &&
        (!page.has_more || compareMessages(message, oldest) >= 0)
    )
    .map(message => message.id)
}

/** Merge HTTP history and realtime events without duplicates or reversed pages. */
export function mergeMessages(...groups: ChatMessage[][]): ChatMessage[] {
  const messages = new Map<number, ChatMessage>()
  for (const group of groups)
    for (const message of group) {
      const existing = messages.get(message.id)
      if (!existing || (message.revision ?? 0) >= (existing.revision ?? 0))
        messages.set(message.id, message)
    }
  return [...messages.values()].sort(compareMessages)
}
