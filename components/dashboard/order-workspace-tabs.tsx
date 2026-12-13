"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const ChatTabActiveContext = createContext(true);

export function useChatTabActive() {
  return useContext(ChatTabActiveContext);
}

type OrderWorkspaceTabsProps = {
  messagesCount: number;
  messagesContent: ReactNode;
  briefContent: ReactNode;
  deliverableContent?: ReactNode;
  deliverableAttention?: boolean;
  sidebar: ReactNode;
};

const triggerClassName = cn(
  "flex-none px-1 pb-2.5 pt-1 text-sm font-medium text-mist",
  "hover:text-white",
  "data-[state=active]:text-white data-[state=active]:after:opacity-100",
  "data-active:text-white data-active:after:opacity-100",
  "after:bg-cyan group-data-horizontal/tabs:after:bottom-[-1px]",
);

export function OrderWorkspaceTabs({
  messagesCount,
  messagesContent,
  briefContent,
  deliverableContent,
  deliverableAttention = false,
  sidebar,
}: OrderWorkspaceTabsProps) {
  const [activeTab, setActiveTab] = useState("brief");
  const isMessages = activeTab === "messages";

  return (
    <ChatTabActiveContext.Provider value={isMessages}>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-3">
        <TabsList
          variant="line"
          className="h-auto w-full justify-start gap-6 border-b border-white/[0.08] p-0"
        >
          <TabsTrigger value="brief" className={triggerClassName}>
            Zadání
          </TabsTrigger>
          <TabsTrigger value="messages" className={triggerClassName}>
            <span>Zprávy</span>
            {messagesCount > 0 ? (
              <span className="rounded-sm bg-white/[0.08] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-mist">
                {messagesCount}
              </span>
            ) : null}
          </TabsTrigger>
          {deliverableContent ? (
            <TabsTrigger value="deliverable" className={triggerClassName}>
              <span>Výstup</span>
              {deliverableAttention ? (
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-cyan"
                />
              ) : null}
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent
          value="messages"
          forceMount
          className={cn(!isMessages && "hidden")}
        >
          {messagesContent}
        </TabsContent>

        <div
          className={cn(
            "grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start",
            isMessages && "hidden",
          )}
        >
          <div className="min-w-0">
            <TabsContent value="brief">{briefContent}</TabsContent>
            {deliverableContent ? (
              <TabsContent value="deliverable">
                {deliverableContent}
              </TabsContent>
            ) : null}
          </div>
          {sidebar}
        </div>
      </Tabs>
    </ChatTabActiveContext.Provider>
  );
}
