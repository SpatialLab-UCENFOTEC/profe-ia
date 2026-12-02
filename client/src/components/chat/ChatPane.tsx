import type { RefObject } from "react";
import { AnimatePresence } from "motion/react";
import type { CatalogSceneSummary, Message } from "../../types";
import { TopBar, type ProviderPickerProps } from "../TopBar";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import { WelcomeScreen } from "./WelcomeScreen";

export function ChatPane({
  messages,
  isLoading,
  isPreviewVisible,
  showOpenPreview,
  streamingHtml,
  streamingSummary,
  input,
  error,
  textareaRef,
  onOpenPreview,
  onInputChange,
  onSend,
  onDismissError,
  providerPicker,
  scenes,
  onScene,
}: {
  messages: Message[];
  isLoading: boolean;
  isPreviewVisible: boolean;
  showOpenPreview: boolean;
  streamingHtml: string | null;
  streamingSummary: string;
  input: string;
  error: string | null;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onOpenPreview: () => void;
  onInputChange: (value: string) => void;
  onSend: (content: string) => void;
  onDismissError: () => void;
  providerPicker: ProviderPickerProps;
  scenes: CatalogSceneSummary[];
  onScene: (scene: CatalogSceneSummary) => void;
}) {
  return (
    <section className={`chat-pane ${isPreviewVisible ? "with-preview" : ""}`}>
      <TopBar showOpenPreview={showOpenPreview} onOpenPreview={onOpenPreview} providerPicker={providerPicker} />
      <div className="conversation">
        <AnimatePresence mode="wait">
          {messages.length === 0 ? (
            <WelcomeScreen key="welcome" onSuggestion={onSend} scenes={scenes} onScene={onScene} disabled={isLoading} />
          ) : (
            <MessageList key="messages" messages={messages} isLoading={isLoading} streamingHtml={streamingHtml} streamingSummary={streamingSummary} />
          )}
        </AnimatePresence>
      </div>
      <Composer input={input} isLoading={isLoading} error={error} textareaRef={textareaRef} onInputChange={onInputChange} onSend={() => onSend(input)} onDismissError={onDismissError} />
    </section>
  );
}
