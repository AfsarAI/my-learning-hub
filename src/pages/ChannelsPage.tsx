import { Plus, Radio } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ChannelCard } from '../components/channels/ChannelCard';
import { ChannelModal } from '../components/channels/ChannelModal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { SearchInput } from '../components/common/SearchInput';
import { useLearning } from '../context/LearningContext';
import type { Channel } from '../types';

export function ChannelsPage() {
  const { data, sortedCategories, getCategoryById, deleteChannel } = useLearning();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState<Channel | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.channels.filter((ch) => {
      if (selectedCategory !== 'all' && ch.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.description.toLowerCase().includes(q)
      );
    });
  }, [data.channels, query, selectedCategory]);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            My Channels
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Curated educational YouTube channels — no algorithm feed required.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingChannel(null);
            setModalOpen(true);
          }}
          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Add Channel
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search saved channels..."
          className="flex-1"
        />
        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="input-field rounded-lg px-3 py-2 text-sm sm:w-48"
        >
          <option value="all">All categories</option>
          {sortedCategories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Radio}
          title={data.channels.length === 0 ? 'No channels saved yet' : 'No matching channels'}
          description={
            data.channels.length === 0
              ? 'Save your favorite programming, CS, and AI/ML educators so you can visit them directly.'
              : 'Try adjusting your search query or category filter.'
          }
          action={
            data.channels.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setEditingChannel(null);
                  setModalOpen(true);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Channel
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((channel) => (
            <ChannelCard
              key={channel.id}
              channel={channel}
              category={getCategoryById(channel.categoryId)}
              onEdit={(ch) => {
                setEditingChannel(ch);
                setModalOpen(true);
              }}
              onDelete={(ch) => setDeletingChannel(ch)}
            />
          ))}
        </div>
      )}

      <ChannelModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingChannel(null);
        }}
        editingChannel={editingChannel}
      />

      <ConfirmDialog
        isOpen={deletingChannel !== null}
        onClose={() => setDeletingChannel(null)}
        onConfirm={() => {
          if (deletingChannel) deleteChannel(deletingChannel.id);
        }}
        title="Remove Channel"
        message={deletingChannel ? `Remove "${deletingChannel.name}" from your saved channels?` : ''}
        confirmLabel="Remove"
      />
    </div>
  );
}
