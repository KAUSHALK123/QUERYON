import { useEffect, useState } from 'react';
import { BookmarkPlus, Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { createPrompt, deletePrompt, listPrompts, updatePrompt } from '../services/api';
import type { SavedPromptRecord } from '../types/api';

interface SavedPromptsPanelProps {
  open: boolean;
  canWrite: boolean;
  onClose: () => void;
  onInsertPrompt: (text: string) => void;
}

export function SavedPromptsPanel({ open, canWrite, onClose, onInsertPrompt }: SavedPromptsPanelProps) {
  const [templates, setTemplates] = useState<SavedPromptRecord[]>([]);
  const [saved, setSaved] = useState<SavedPromptRecord[]>([]);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [promptText, setPromptText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await listPrompts();
      setTemplates(res.templates);
      setSaved(res.saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load prompts.');
    }
  };

  useEffect(() => {
    if (open) void load();
  }, [open]);

  if (!open) return null;

  const handleSave = async () => {
    if (!title.trim() || !promptText.trim()) return;
    setError(null);
    try {
      if (editingId) {
        await updatePrompt(editingId, { title: title.trim(), prompt_text: promptText.trim() });
      } else {
        await createPrompt({ title: title.trim(), prompt_text: promptText.trim() });
      }
      setEditingId(null);
      setTitle('');
      setPromptText('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save prompt.');
    }
  };

  const handleDelete = async (id: string) => {
    await deletePrompt(id);
    await load();
  };

  const q = search.trim().toLowerCase();
  const filteredSaved = saved.filter(
    (p) => p.title.toLowerCase().includes(q) || p.prompt_text.toLowerCase().includes(q)
  );
  const filteredTemplates = templates.filter(
    (p) => p.title.toLowerCase().includes(q) || p.prompt_text.toLowerCase().includes(q)
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-[24px] bg-[var(--card-bg)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <BookmarkPlus className="w-4 h-4 text-[#258B87]" />
            Saved Prompts & Templates
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--card-subtle)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved prompts..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#258B87]"
            />
          </div>

          {canWrite && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-4 space-y-2.5">
              <div className="font-bold text-[var(--text-primary)]">
                {editingId ? 'Edit saved prompt' : 'Save a new prompt'}
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Prompt title (e.g. Monthly revenue check)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="Enter reusable question..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2 text-xs"
              />
              {error && <div className="text-red-500">{error}</div>}
              <div className="flex justify-end gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setTitle('');
                      setPromptText('');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)]"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#202020] text-[#D2F45C] font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {editingId ? 'Update' : 'Save prompt'}
                </button>
              </div>
            </div>
          )}

          {filteredSaved.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold uppercase tracking-wider text-[11px] text-[var(--text-muted)]">
                Your Saved Prompts
              </div>
              {filteredSaved.map((p) => (
                <div
                  key={p.prompt_id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] p-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--text-primary)]">{p.title}</div>
                    <div className="text-[var(--text-secondary)] mt-0.5">{p.prompt_text}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onInsertPrompt(p.prompt_text);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#202020] text-[#D2F45C] font-bold"
                    >
                      Insert
                    </button>
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(p.prompt_id);
                            setTitle(p.title);
                            setPromptText(p.prompt_text);
                          }}
                          className="p-1.5 rounded-lg hover:bg-[var(--card-subtle)]"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(p.prompt_id)}
                          className="p-1.5 rounded-lg hover:bg-[var(--card-subtle)] text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <div className="font-bold uppercase tracking-wider text-[11px] text-[var(--text-muted)]">
              Built-in Analytical Templates
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {filteredTemplates.map((t) => (
                <button
                  key={t.prompt_id}
                  type="button"
                  onClick={() => {
                    onInsertPrompt(t.prompt_text);
                    onClose();
                  }}
                  className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--card-subtle)] p-3 hover:border-[#258B87] transition"
                >
                  <div className="font-bold text-[var(--text-primary)]">{t.title}</div>
                  <div className="text-[var(--text-secondary)] mt-0.5 line-clamp-2">{t.prompt_text}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
