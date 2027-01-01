import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_BUDGET, jitteredBackoff, type ChannelStatus, type RealtimeAdapter, type RealtimeBudget } from "@tutors/realtime";

/**
 * Every channel is private, so the policies on realtime.messages decide who may use it: a browser, which holds
 * only the public key, may receive and may not send (20261218000100_live_topics_receive_only.sql). The broker
 * keeps a public channel of the same name apart, so an event sent there reaches nobody here.
 *
 * The only module that drives Supabase Realtime channels. It translates; budgets, backoff and
 * counting belong to the gateway in @tutors/realtime.
 */
export function supabaseRealtimeAdapter(client: SupabaseClient): RealtimeAdapter {
  return {
    async publish(topic, event, payload) {
      // httpSend posts over REST, so publishing never opens a socket or joins the topic.
      await client.channel(topic, { config: { private: true, broadcast: { self: false } } }).httpSend(event, payload);
    },

    join(topic, options, onMessage, onStatus) {
      const channel = client
        .channel(topic, { config: { private: true, broadcast: { self: options.self } } })
        .on("broadcast", { event: "*" }, (message: { event: string; payload?: unknown }) => onMessage(message.event, message.payload))
        .subscribe((status: `${ChannelStatus}`) => onStatus(status as ChannelStatus));
      return {
        send: (event, payload) => channel.send({ type: "broadcast", event, payload }),
        leave: () => client.removeChannel(channel)
      };
    }
  };
}

/** Client options that match the gateway's budget: the server-side event cap and jittered socket reconnects. */
export function realtimeClientOptions(budget: RealtimeBudget = DEFAULT_BUDGET) {
  return {
    params: { eventsPerSecond: budget.eventsPerSecond },
    reconnectAfterMs: (tries: number) => jitteredBackoff(tries, budget)
  };
}
