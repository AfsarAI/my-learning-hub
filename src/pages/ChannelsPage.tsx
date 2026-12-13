import { Plus, Radio, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChannelCard } from '../components/channels/ChannelCard';
import { ChannelModal } from '../components/channels/ChannelModal';
import { CategoryChipsBar } from '../components/common/CategoryChipsBar';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { SearchInput } from '../components/common/SearchInput';
import { useLanguage } from '../context/LanguageContext';
import { useLearning } from '../context/LearningContext';
import type { Channel } from '../types';

export function ChannelsPage() {
  const {
    data,
    sortedCategories,
    resolvedApi,
    getCategoryById,
    deleteChannel,
    syncAllMissingChannels,
  } = useLearning();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState<Channel | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const missingMetadataCount = useMemo(
    () =>
      data.channels.filter((c) => !c.channelId || !c.avatarUrl || !c.uploadsPlaylistId).length,
    [data.channels]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.channels.filter((ch) => {
      if (selectedCategory !== 'all' && ch.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.description.toLowerCase().includes(q) ||
        (ch.handle ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.channels, query, selectedCategory]);

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      await syncAllMissingChannels();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to sync channels.');
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {t.nav.myChannels}
          </h1>
          <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Browse your favorite teachers inside the app with zero distracting home feeds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resolvedApi.available && missingMetadataCount > 0 && (
            <button
              type="button"
              disabled={syncingAll}
              onClick={() => void handleSyncAll()}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin text-emerald-500' : ''}`} />
              {syncingAll ? 'Syncing...' : `Sync Channel Info (${missingMetadataCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingChannel(null);
              setModalOpen(true);
            }}
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t.header.addChannel}
          </button>
        </div>
      </div>

      {data.channels.length > 0 && (
        <div className="space-y-3">
          <CategoryChipsBar
            categories={sortedCategories}
            selectedCategoryId={selectedCategory}
            onSelect={setSelectedCategory}
            allCount={data.channels.length}
            getCount={(catId) => data.channels.filter((c) => c.categoryId === catId).length}
            layoutId="channels-cat-chip"
          />

          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search saved channels by name, @handle, or notes..."
            className="max-w-md"
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={Radio}
          title={data.channels.length === 0 ? 'No channels saved yet' : 'No matching channels'}
          description={
            data.channels.length === 0
              ? 'Save your favorite programming, CS, and AI/ML educators to browse their videos and playlists directly inside My Learning Hub.'
              : 'Try adjusting your search query or category chip filter.'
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
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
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
