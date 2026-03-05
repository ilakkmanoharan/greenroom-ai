import { useState } from "react";
import { useDbInit } from "./hooks/useDbInit";
import { Sidebar } from "./components/Sidebar";
import { TranscriptPanel } from "./components/TranscriptPanel";
import { KnowledgePanel } from "./components/KnowledgePanel";
import { NotesPanel } from "./components/NotesPanel";

function App() {
  useDbInit();
  const [activeTab, setActiveTab] = useState<"transcript" | "knowledge" | "notes">("transcript");

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
      <main className="flex-1 flex flex-col min-w-0 bg-zinc-900/50">
        {activeTab === "transcript" && <TranscriptPanel />}
        {activeTab === "knowledge" && <KnowledgePanel />}
        {activeTab === "notes" && <NotesPanel />}
      </main>
    </div>
  );
}

export default App;
