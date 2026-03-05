import { useCallback, useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";

interface DocumentInfo {
  id: number;
  path: string;
  kind: string;
  title: string;
  created_at: number;
}

function isTauri(): boolean {
  return typeof window !== "undefined" && !!(window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
}

export function KnowledgePanel() {
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [askLoading, setAskLoading] = useState(false);
  const [openaiKey, setOpenaiKey] = useState("");

  const loadDocuments = useCallback(async () => {
    if (!isTauri()) return;
    setLoading(true);
    try {
      const list = await invoke<DocumentInfo[]>("list_documents");
      setDocuments(list);
    } catch (e) {
      console.error("list_documents failed:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isTauri()) loadDocuments();
  }, [loadDocuments]);

  const handleUpload = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const path = await open({
        multiple: false,
        directory: false,
        filters: [
          { name: "Documents", extensions: ["pdf", "txt", "md"] },
        ],
      });
      if (path && typeof path === "string") {
        setLoading(true);
        await invoke("upload_document", { path });
        await loadDocuments();
      }
    } catch (e) {
      console.error("upload_document failed:", e);
    } finally {
      setLoading(false);
    }
  }, [loadDocuments]);

  const handleAsk = useCallback(async () => {
    if (!question.trim() || !isTauri()) return;
    setAskLoading(true);
    setAnswer(null);
    try {
      const key = openaiKey.trim() || undefined;
      const result = await invoke<string>("ask_question", {
        question: question.trim(),
        openai_api_key: key,
      });
      setAnswer(result);
    } catch (e) {
      setAnswer(`Error: ${String(e)}`);
    } finally {
      setAskLoading(false);
    }
  }, [question, openaiKey]);

  return (
    <div className="flex flex-col h-full">
      <header className="shrink-0 px-6 py-4 border-b border-zinc-800">
        <h2 className="text-lg font-medium text-zinc-200">Knowledge bank</h2>
        <p className="text-sm text-zinc-500 mt-0.5">
          Upload resume, job details, and prep notes. Ask questions over your docs (Ollama or OpenAI).
        </p>
      </header>
      <div className="flex-1 overflow-auto p-6 space-y-6">
        <section>
          <div className="flex items-center gap-3 mb-3">
            <button
              type="button"
              onClick={handleUpload}
              disabled={!isTauri() || loading}
              className="px-4 py-2 rounded-lg bg-emerald-600/20 text-emerald-400 text-sm font-medium hover:bg-emerald-600/30 disabled:opacity-50"
            >
              {loading ? "Uploading…" : "Upload document (PDF, TXT, MD)"}
            </button>
            {isTauri() && (
              <button
                type="button"
                onClick={loadDocuments}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-zinc-700 text-zinc-200 text-sm hover:bg-zinc-600 disabled:opacity-50"
              >
                Refresh list
              </button>
            )}
          </div>
          {documents.length > 0 && (
            <ul className="text-sm text-zinc-300 space-y-1">
              {documents.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <span className="text-zinc-500">{d.kind}</span>
                  <span>{d.title || d.path}</span>
                </li>
              ))}
            </ul>
          )}
          {isTauri() && documents.length === 0 && !loading && (
            <p className="text-zinc-500 text-sm">No documents yet. Upload PDF, TXT, or MD.</p>
          )}
        </section>

        <section>
          <h3 className="text-sm font-medium text-zinc-300 mb-2">Ask a question (RAG)</h3>
          <p className="text-xs text-zinc-500 mb-2">
            Uses Ollama (localhost:11434) if running, else OpenAI if API key is set.
          </p>
          <input
            type="password"
            placeholder="OpenAI API key (optional)"
            value={openaiKey}
            onChange={(e) => setOpenaiKey(e.target.value)}
            className="w-full max-w-md mb-2 px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm placeholder-zinc-500"
          />
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Ask from your documents…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAsk()}
              className="flex-1 max-w-md px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm placeholder-zinc-500"
            />
            <button
              type="button"
              onClick={handleAsk}
              disabled={!isTauri() || askLoading}
              className="px-4 py-2 rounded-lg bg-emerald-600/20 text-emerald-400 text-sm font-medium hover:bg-emerald-600/30 disabled:opacity-50"
            >
              {askLoading ? "…" : "Ask"}
            </button>
          </div>
          {answer !== null && (
            <div className="mt-3 p-3 rounded-lg bg-zinc-800/50 text-zinc-200 text-sm whitespace-pre-wrap">
              {answer}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
