"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { channelName, isLiveMessage, LIVE_EVENT, type LiveMessage } from "./protocol";

export type ChannelStatus = "connecting" | "connected" | "disconnected";

export type LiveChannel = {
  send(msg: LiveMessage): void;
  close(): void;
};

export type OpenChannel = (
  pairCode: string,
  onMessage: (msg: LiveMessage) => void,
  onStatus: (status: ChannelStatus) => void,
) => LiveChannel;

/** Supabase Realtime broadcast channel for one session's pair code. */
export const openSupabaseChannel: OpenChannel = (pairCode, onMessage, onStatus) => {
  const supabase = createClient();
  const channel = supabase.channel(channelName(pairCode), {
    config: { broadcast: { self: false, ack: false } },
  });
  channel.on("broadcast", { event: LIVE_EVENT }, ({ payload }) => {
    if (isLiveMessage(payload)) onMessage(payload);
  });
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") onStatus("connected");
    else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
      onStatus("disconnected");
    }
  });
  return {
    send(msg) {
      void channel.send({ type: "broadcast", event: LIVE_EVENT, payload: msg });
    },
    close() {
      void supabase.removeChannel(channel);
    },
  };
};

/** Subscribes to a session's channel for the lifetime of the component. */
export function useLiveChannel(
  pairCode: string,
  onMessage: (msg: LiveMessage) => void,
  open: OpenChannel = openSupabaseChannel,
) {
  const [status, setStatus] = useState<ChannelStatus>("connecting");
  const channelRef = useRef<LiveChannel | null>(null);
  const handlerRef = useRef(onMessage);

  useEffect(() => {
    handlerRef.current = onMessage;
  });

  useEffect(() => {
    const channel = open(pairCode, (m) => handlerRef.current(m), setStatus);
    channelRef.current = channel;
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [pairCode, open]);

  const send = useCallback((msg: LiveMessage) => channelRef.current?.send(msg), []);
  return { status, send };
}
