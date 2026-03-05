
import { useForm } from "react-hook-form";
import { useEffect, useRef, useState } from "react";
import API from "@/api/axios";
import ReactMarkdown from "react-markdown";

export default function ChatWindow({
  current,
  messages,
  setMessages
}) {
  const { register, handleSubmit, reset } = useForm();
  const bottomRef = useRef();

  const [isStreaming, setIsStreaming] = useState(false);
  const [uploadStatus, setUploadStatus] = useState(null);
  const [attachedFile, setAttachedFile] = useState(null);

  // const token = localStorage.getItem("token");

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // =========================
  // 📎 Upload File
  // =========================
  const uploadFile = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      alert("Only PDF allowed");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      await API.post("/documents/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });

      // ✅ Save file locally for UI display
      setAttachedFile({
        name: file.name,
        size: (file.size / 1024).toFixed(1) + " KB"
      });

    } catch (err) {
      alert("Upload failed");
    }
  };

  const removeFile = () => {
    setAttachedFile(null);
  };

  // =========================
  // 🚀 Streaming Send
  // =========================
  const sendMessage = async (data) => {
    if (!data.question?.trim()) return;

    setIsStreaming(true);

    const userMessage = {
      role: "user",
      content: data.question.trim()
    };

    // Add user + assistant placeholder safely
    setMessages(prev => [
      ...prev,
      userMessage,
      { role: "assistant", content: "" }
    ]);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_BASE_URL}/api/rag/stream`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("token")}`
          },
          body: JSON.stringify({
            question: data.question.trim(),
            conversationId: current?._id
          })
        }
      );

      if (!response.body) {
        throw new Error("No response body");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");

      let fullText = "";
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split("\n");
        buffer = parts.pop(); // keep last partial line

        for (const part of parts) {
          if (!part.startsWith("data:")) continue;

          const payload = part.replace("data:", "").trim();

          if (payload === "[DONE]") {
            setIsStreaming(false);
            break;
          }

          try {
            const parsed = JSON.parse(payload);

            if (parsed.text) {
              fullText += parsed.text;

              // Update last assistant message only
              setMessages(prev => {
                const updated = [...prev];
                const lastIndex = updated.length - 1;

                if (updated[lastIndex]?.role === "assistant") {
                  updated[lastIndex] = {
                    ...updated[lastIndex],
                    content: fullText
                  };
                }

                return updated;
              });
            }
          } catch (err) {
            console.error("Stream parse error:", err);
          }
        }
      }

    } catch (err) {
      console.error("Streaming failed:", err);
    } finally {
      setIsStreaming(false);
      reset();

      try {
        const res = await API.get("/conversations");

        window.dispatchEvent(
          new CustomEvent("refreshConversations", {
            detail: res.data.data
          })
        );
      } catch (err) {
        console.error("Failed to refresh conversations", err);
      }

    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#0f0f0f] text-white w-full">

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto px-6 py-10">
        <div className="max-w-3xl mx-auto space-y-6">

          {messages.length === 0 && (
            <div className="text-center text-gray-400 mt-20">
              <h2 className="text-2xl font-semibold mb-2">
                How can I help you today?
              </h2>
              {uploadStatus && (
                <p className="text-sm mt-3 text-emerald-400">
                  {uploadStatus}
                </p>
              )}
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i}
              className={`flex ${m.role === "user"
                ? "justify-end"
                : "justify-start"
                }`}
            >
              <div
                className={`px-5 py-3 rounded-2xl text-sm leading-relaxed max-w-[80%] text-left ${m.role === "user"
                  ? "bg-emerald-600"
                  : "bg-[#1e1e1e]"
                  }`}
              >
                <ReactMarkdown>{m.content}</ReactMarkdown>
              </div>
            </div>
          ))}

          {isStreaming && (
            <div className="bg-[#1e1e1e] px-5 py-3 rounded-2xl w-fit animate-pulse">
              Thinking...
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>




      {/* Input Section */}
      <div className="border-t border-gray-800 bg-[#111] py-4">

        {/* Attached File Preview */}
        {attachedFile && (
          <div className="max-w-3xl mx-auto mb-3 px-4">
            <div className="flex items-center justify-between bg-[#1e1e1e] border border-gray-700 rounded-lg px-4 py-2 text-sm text-white">

              <div className="flex items-center gap-3">
                <span className="text-emerald-400">📄</span>
                <div>
                  <p className="font-medium">{attachedFile.name}</p>
                  <p className="text-xs text-gray-400">
                    {attachedFile.size}
                  </p>
                </div>
              </div>

              <button
                onClick={removeFile}
                className="text-gray-400 hover:text-red-500 text-lg"
              >
                ✕
              </button>

            </div>
          </div>
        )}

        <div className="max-w-3xl mx-auto px-4">

          {uploadStatus && (
            <div className="text-xs text-emerald-400 mb-2">
              {uploadStatus}
            </div>
          )}

          <form
            onSubmit={handleSubmit(sendMessage)}
            className="flex items-center bg-[#1e1e1e] rounded-full px-4 py-2 gap-3"
          >

            {/* Upload Icon */}
            <label className="cursor-pointer text-gray-400 hover:text-white">
              ⬆️
              <input
                type="file"
                hidden
                accept=".pdf"
                onChange={uploadFile}
              />
            </label>

            <input
              {...register("question", { required: true })}
              disabled={isStreaming}
              placeholder="Message AI..."
              className="flex-1 bg-transparent outline-none text-sm placeholder-gray-500"
            />

            <button
              type="submit"
              disabled={isStreaming}
              className="bg-emerald-600 hover:bg-emerald-700 px-4 py-1 rounded-full text-sm disabled:opacity-50"
            >
              {isStreaming ? "..." : "Send"}
            </button>

          </form>

          <p className="text-xs text-gray-500 text-center mt-3">
            AI can make mistakes. Verify important information.
          </p>

        </div>
      </div>

    </div>
  );
}