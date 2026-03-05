import { useAppStore } from "@/stores/appStore";

const tabs = [
  { id: "transcript" as const, label: "Transcript", icon: "📝" },
  { id: "knowledge" as const, label: "Knowledge", icon: "📚" },
  { id: "notes" as const, label: "Notes", icon: "📋" },
];

type TabId = (typeof tabs)[number]["id"];

interface SidebarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
}

export function Sidebar({ activeTab, onTabChange }: SidebarProps) {
  return (
    <aside className="w-56 shrink-0 border-r border-zinc-800 bg-zinc-900/80 flex flex-col">
      <div className="p-4 border-b border-zinc-800">
        <h1 className="font-semibold text-lg text-zinc-100">Greenroom AI</h1>
        <p className="text-xs text-zinc-500 mt-0.5">Meeting & interview companion</p>
      </div>
      <nav className="p-2 flex-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm transition-colors ${
              activeTab === tab.id
                ? "bg-emerald-600/20 text-emerald-400"
                : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            }`}
          >
            <span className="text-lg">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </nav>
      <div className="p-2 border-t border-zinc-800">
        <StatusIndicator />
      </div>
    </aside>
  );
}

function StatusIndicator() {
  const dbInitialized = useAppStore((s) => s.dbInitialized);
  const recordingState = useAppStore((s) => s.recordingState);

  const label = recordingState === "recording" ? "Recording" : dbInitialized ? "Ready" : "Initializing…";
  const dotColor = recordingState === "recording" ? "bg-red-500" : dbInitialized ? "bg-emerald-500" : "bg-amber-500";

  return (
    <div className="flex items-center gap-2 px-3 py-2 text-xs text-zinc-500">
      <span className={`w-2 h-2 rounded-full ${dotColor}`} aria-hidden />
      {label}
    </div>
  );
}
