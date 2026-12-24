"use client";

import { ArrowUp } from "lucide-react";
import { useState } from "react";
import { suggestions } from "@/lib/suggestions";
import { useThread } from "./thread-provider";
import { Button } from "./ui/button";
import { inputClass } from "./ui/field";
import { Modal } from "./ui/modal";

export function AskDialog({ onClose }: { onClose: () => void }) {
  const { ask } = useThread();
  const [text, setText] = useState("");

  const send = (prompt: string) => {
    if (!prompt.trim()) return;
    onClose();
    void ask(prompt.trim());
  };

  return (
    <Modal title="Ask Orbit" onClose={onClose} className="max-w-lg">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send(text);
        }}
      >
        <input
          autoFocus
          value={text}
          maxLength={4000}
          onChange={(event) => setText(event.target.value)}
          placeholder="What would you like done?"
          aria-label="Your request"
          className={inputClass}
        />
        <Button
          type="submit"
          variant="primary"
          size="icon"
          className="size-11"
          aria-label="Ask"
          disabled={!text.trim()}
        >
          <ArrowUp className="size-4.5" />
        </Button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        {suggestions.map((item) => (
          <Button key={item.prompt} size="sm" onClick={() => send(item.prompt)}>
            {item.label}
          </Button>
        ))}
      </div>
    </Modal>
  );
}
