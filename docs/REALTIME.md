# Realtime chat and status updates

How private chat and exchange status reach the two participants. This is the
client side of `supabase/migrations/0003_realtime.sql` and the v2 contract in
`docs/CONTRACT.md`.

## What is published, and why

| Table | Publication | Replica identity | Why |
|---|---|---|---|
| `public.messages` | yes | default (primary key) | New messages appear live. Rows are insert-only, so the key is enough. |
| `public.exchanges` | yes | `full` | The recipient sees `proposed → accepted` and both see `→ completed` without a refresh. FULL identity sends the whole new row on UPDATE. |
| `public.profiles`, `public.listings` | no | — | Discovery and suggestions are read on load. v2 does not push them. |

An exchange row now names four listings:
`proposer_offer_listing_id`, `proposer_request_listing_id`,
`recipient_offer_listing_id`, `recipient_request_listing_id`, plus
`proposer_confirmed_at` / `recipient_confirmed_at`. All of these arrive in the
UPDATE payload because the identity is `full`.

## Why a third account sees nothing

Delivery uses **Realtime Postgres Changes**, not broadcast channels. For each
subscriber, Supabase Realtime applies the table's `SELECT` policy under that
subscriber's JWT before it sends a change. The policies allow reading `messages`
and `exchanges` only for the two participants, so:

- a third signed-in account can subscribe with the same filter and channel name;
- it receives **no** rows;
- nothing is sent over the wire for rows the subscriber cannot select.

v2 uses no private broadcast channel, so there is no policy on
`realtime.messages` and no client-side fan-out. Do not add client broadcast
channels for chat: that would move authorization into client code.

## Subscribing to new messages

Payloads are database rows (snake_case). Map them with the same helper the
history read uses, so both paths produce the same UI object.

```ts
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import type { Message } from './types'

type MessageRow = {
  id: string
  exchange_id: string
  sender_id: string
  body: string
  created_at: string
}

const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  exchangeId: r.exchange_id,
  senderId: r.sender_id,
  body: r.body,
  createdAt: r.created_at,
})

export function subscribeToMessages(
  supabase: SupabaseClient,
  exchangeId: string,
  onMessage: (message: Message) => void,
): RealtimeChannel {
  const channel = supabase
    .channel(`messages:${exchangeId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `exchange_id=eq.${exchangeId}`,
      },
      (payload) => onMessage(toMessage(payload.new as MessageRow)),
    )
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('chat realtime:', status) // show a "reconnecting" hint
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

## Subscribing to exchange changes

The app subscribes to all exchange changes and lets RLS decide which arrive.
No `filter` is needed; a filter on `id` works too, and also delivers nothing to
a non-participant.

```ts
export function subscribeToExchanges(supabase: SupabaseClient, onChange: () => void) {
  const channel = supabase
    .channel(`exchanges:${crypto.randomUUID()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'exchanges' },
      () => onChange(),
    )
    .subscribe()
  return () => {
    void supabase.removeChannel(channel)
  }
}
```

`onChange` re-reads the inbox. Re-reading is simpler and safer than merging a
payload: the row may have changed again between the event and the read.

Both participants need this. The proposer learns that the proposal was accepted,
declined or cancelled; both learn that the exchange became `completed` when the
second confirmation arrives.

## Sending a message

Realtime delivers; it does not write.

```ts
const { data, error } = await supabase
  .from('messages')
  .insert({ exchange_id: exchangeId, sender_id: userId, body })
  .select()
  .single()
```

The `INSERT` policy and the trigger require `sender_id = auth.uid()`, a
participant of the exchange, and an exchange in `accepted`. A rejected insert
publishes no event.

The exchange itself is written by direct `update` from the UI (there are no RPCs
in v2). The trigger, not the client, decides whether a transition is legal and
sets `now()` on the confirmation timestamps and on `updated_at`. See
`docs/FRONTEND_CONTRACT.md`.

## Load first, then subscribe

```ts
const { data: history } = await supabase
  .from('messages')
  .select('*')
  .eq('exchange_id', exchangeId)
  .order('created_at', { ascending: true })

setMessages(history ?? [])
const channel = subscribeToMessages(supabase, exchangeId, (m) =>
  setMessages((prev) => mergeById(prev, [m])),
)
```

Fetching before subscribing can miss a message that arrives during the fetch.
Fetching once more after `subscribe()` resolves, and merging by `id`, closes the
gap. Duplicates are harmless with the merge.

## Reconnects and missed rows

`supabase-js` reconnects and re-joins the channel by itself. Postgres Changes
does **not** replay what happened while the client was offline. On every return
to `SUBSCRIBED` after a drop, re-fetch what was missed:

```ts
function onReconnected() {
  const since = messages.length > 0 ? messages[messages.length - 1].createdAt : null
  let query = supabase
    .from('messages')
    .select('*')
    .eq('exchange_id', exchangeId)
    .order('created_at', { ascending: true })
  if (since) query = query.gt('created_at', since)
  return query.then(({ data }) => setMessages((prev) => mergeById(prev, data ?? [])))
}
```

Track the previous channel status so the first `SUBSCRIBED` does not trigger a
second full fetch.

## Ordering and de-duplication

- Order by `created_at`, then by `id` as a stable tie-break.
- Key the list by `id` and merge by `id`.
- Server timestamps are set by Postgres. Never sort on the client clock.
- A pushed message does not contain the sender's display name. Join it from the
  profiles already loaded.
- Two messages can share a `created_at`. Never sort on time alone.

## Subscribe only while the swap is live

Open chat for `accepted` exchanges and keep the history readable after
`completed`. For `proposed`, `declined` and `cancelled`, show the status and do
not subscribe to `messages`: the policy returns nothing anyway, and an empty
channel only confuses the screen.

## Manual test with two browser sessions

1. `npm run dev`. Open the app as Aisha in a normal window.
2. Open the same URL in a private window as Maya.
3. As Aisha, propose a reciprocal swap to Maya.
4. As Maya, accept. Aisha's screen moves to `accepted` with no refresh.
5. Open the conversation on both screens. Send a message as Aisha. It appears in
   Maya's window within about a second.
6. Send several messages quickly from both sides. Order matches in both windows
   and no message appears twice.
7. Set Aisha's tab to Offline for a few seconds, send messages as Maya, go back
   online. Aisha's window fills the gap after the reconnect.
8. Sign in as Sam in a third window. Sam cannot open the exchange and its screens
   never show the conversation or its messages.

The SQL check for the same rule is `tests/rls_check.sql` via
`scripts/verify-rls.sh` (see `docs/VERIFY.md`). The browser test checks the UI;
the SQL check checks the policy.

## Limits

- No read receipts, typing indicators or presence.
- No push or notification when the app is closed.
- No replay of offline history; the client re-fetches on reconnect.
- No pagination: the chat loads the full history once.
- The `exchanges` UPDATE event reaches only the two participants. An unrelated
  account sees nothing even if it guesses the exchange id.
