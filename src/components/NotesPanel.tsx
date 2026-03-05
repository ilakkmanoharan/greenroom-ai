export function NotesPanel() {
  return (
    <div className="flex flex-col h-full">
      <header className="shrink-0 px-6 py-4 border-b border-zinc-800">
        <h2 className="text-lg font-medium text-zinc-200">Structured notes</h2>
        <p className="text-sm text-zinc-500 mt-0.5">
          Chapters, action items, and decisions from your meetings. Chat over notes and generate follow-up emails.
        </p>
      </header>
      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-3xl mx-auto text-zinc-400 text-sm">
          <p>No meeting notes yet.</p>
          <p className="mt-2">Notes are generated from recorded meetings.</p>
        </div>
      </div>
    </div>
  );
}
