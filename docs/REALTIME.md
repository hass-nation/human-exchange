# Realtime chat and status updates

This document describes how the private exchange conversation and the exchange
status reach the two participants. It is the client side of
`supabase/migrations/0003_realtime.sql`.

## What is published, and why

| Table | Publication | Replica identity | Why |
|---|---|---|---|
| `public.messages` | yes | default (primary key) | New messages in an accepted exchange appear live. Rows are insert-only, so a key identity is enough. |
| `public.exchanges` | yes | `full` | The recipient sees `proposed → accepted`, and both see `→ completed`, without a refresh. FULL identity sends the complete new row on UPDATE. |
| `public.profiles`, `public.listings` | no | — | Discovery and suggestion lists are read on load. v1 does not push them. |

## Why a third account sees nothing

Delivery uses **Realtime Postgres Changes**, not broadcast channels. For each
subscriber, Supabase Realtime runs the table's `SELECT` policy under that
subscriber's JWT before it sends a change. The policies in `0002_rls.sql` allow
reading `messages` and `exchanges` only for the two participants. So:

- A third signed-in account can call `channel.subscribe()` with the same filter.
- It receives **no** rows. The filter is applied after the RLS check.
- Nothing is sent over the wire for rows the subscriber cannot select.

v1 uses no private broadcast channel, so there is no policy on
`realtime.messages` and no client-side fan-out. Do not add client broadcast
channels for chat: they would move authorization into client code.

## Subscribing to new messages

```ts
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import type { Message } from './types' // matches docs/FRONTEND_CONTRACT.md

export function subscribeToMessages(
  supabase: SupabaseClient,
  exchangeId: string,
  onMessage: (message: Message) => void,
): RealtimeChannel {
  const channel = supabase
    .channel(`exchange:${exchangeId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `exchange_id=eq.${exchangeId}`,
      },
      (payload) => onMessage(payload.new as Message),
    )
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        // Show a "reconnecting" hint; supabase-js retries by itself.
        console.warn('chat realtime:', status)
      }
    })

  return channel
}
```

Clean up on unmount:

```ts
const channel = subscribeToMessages(supabase, exchangeId, handleMessage)
return () => {
  void supabase.removeChannel(channel)
}
```

## Subscribing to exchange status changes

```ts
export function subscribeToExchange(
  supabase: SupabaseClient,
  exchangeId: string,
  onExchange: (exchange: Exchange) => void,
): RealtimeChannel {
  return supabase
    .channel(`exchange-status:${exchangeId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'exchanges',
        filter: `id=eq.${exchangeId}`,
      },
      (payload) => onExchange(payload.new as Exchange),
    )
    .subscribe()
}
```

Both participants use the same code. The proposer needs it to learn that the
proposal was accepted or declined; the recipient needs it to see the final
`completed` state after both confirmations.

## Sending a message

Realtime delivers; it does not write. Insert with the normal client:

```ts
const { data, error } = await supabase
  .from('messages')
  .insert({ exchange_id: exchangeId, sender_id: userId, body })
  .select()
  .single()
```

The `INSERT` policy requires that `sender_id = auth.uid()`, that the caller is a
participant of the exchange, and that the exchange status is `accepted`. If the
insert is rejected, no event is published.

Write paths for the exchange itself are the RPCs in `docs/CONTRACT.md`
(`respond_to_exchange`, `cancel_exchange`, `confirm_exchange_completion`).

## Load first, then subscribe

Always fetch the history, then subscribe, then re-fetch once:

```ts
const { data: history } = await supabase
  .from('messages')
  .select('*')
  .eq('exchange_id', exchangeId)
  .order('created_at', { ascending: true })

setMessages(history ?? [])
const channel = subscribeToMessages(supabase, exchangeId, (m) => setMessages(appendUnique(m)))
```

Fetching before subscribing risks missing a message that arrives during the
fetch. Fetching immediately after `subscribe()` resolves and merging by `id`
closes that gap.

## Reconnects and missed rows

`supabase-js` reconnects on its own and re-joins the channel. Postgres Changes
does **not** replay what happened while the client was offline. On every
transition back to `SUBSCRIBED` after a drop, re-fetch what was missed:

```ts
function onReconnected() {
  const since = messages.length > 0 ? messages[messages.length - 1].created_at : null
  let query = supabase
    .from('messages')
    .select('*')
    .eq('exchange_id', exchangeId)
    .order('created_at', { ascending: true })
  if (since) query = query.gt('created_at', since)
  return query.then(({ data }) => setMessages((prev) => mergeById(prev, data ?? [])))
}
```

Track the previous channel status in the subscribe callback so the initial
`SUBSCRIBED` does not trigger a second full fetch.

## Ordering and de-duplication

- Order by `created_at`, then by `id` as a stable tie-break.
- Key the list by `id` and merge by `id`. A message can arrive twice (a push and
  a re-fetch); the merge makes that harmless.
- Server timestamps are set by Postgres. Do not sort by the client clock.
- Do not assume the pushed message includes the sender's `display_name`. Either
  join it from the profiles you already loaded, or re-fetch the row by `id`.
- Two messages can share a `created_at`. Never sort on time alone.

## Subscribe only when the exchange is accepted

The chat UI opens for `accepted` and `completed` exchanges. For `proposed`,
`declined`, and `cancelled`, show status and do not subscribe to `messages` —
the RLS policy returns nothing anyway, and an empty channel only confuses the
status display.

## Manual test with two browser sessions

1. Run `npm run dev` and open the app in a normal window as Aisha.
2. Open the same URL in a private window (or a second browser profile) as Maya.
3. As Aisha, propose the reciprocal exchange to Maya.
4. As Maya, accept. Aisha's exchange screen must move to `accepted` with no
   refresh (this is the `exchanges` UPDATE event).
5. Open the conversation on both screens. Send a message from Aisha. It must
   appear in Maya's window in about a second, with the sender's own message
   already shown by the insert response, not by the push.
6. Send several messages quickly from both sides. Order must be the same in both
   windows and no message may appear twice.
7. Stop the Aisha tab's network (DevTools → Network → Offline) for a few
   seconds, send messages from Maya, then go back online. Aisha's window must
   fill the gap after the reconnect (the re-fetch in "Reconnects and missed
   rows").
8. Sign in as the third demo account (Sam) in a third window. Sam cannot open
   the exchange. Sam's screens must not show the conversation or its messages.

For a database-level check that a non-participant cannot select the rows, run
`tests/rls_check.sql` with `scripts/verify-rls.sh` (see `docs/VERIFY.md`). The
manual test above checks the UI; the SQL check checks the policy.

## Limits of this approach

- No read receipts, typing indicators, or presence. Each would need
  presence/broadcast and a new policy; out of scope for v1.
- No notifications when the app is closed, and no mobile push. A student sees a
  new message only while the conversation is open, or after a reload.
- No history replay for offline periods; the client re-fetches on reconnect.
- Delivery is at-most-once from the client's point of view, in order per
  connection, but the merge-by-`id` step is still required.
- The `exchanges` UPDATE event is sent to both participants only. An unrelated
  account sees nothing, even if it guesses the exchange id.
- A large exchange is not paginated in v1; the chat loads the full history once.
