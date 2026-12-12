import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ListPlus,
  ListVideo,
  Pencil,
  PlaySquare,
  Plus,
  Radio,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CategoryModal } from '../components/categories/CategoryModal';
import { ChannelCard } from '../components/channels/ChannelCard';
import { ChannelModal } from '../components/channels/ChannelModal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { AddPlaylistModal } from '../components/playlists/AddPlaylistModal';
import { PlaylistCard } from '../components/playlists/PlaylistCard';
import { AddVideoModal } from '../components/videos/AddVideoModal';
import { VideoCard } from '../components/videos/VideoCard';
import { useLearning } from '../context/LearningContext';
import type { Channel, Playlist, Video } from '../types';
import { getCategoryAccent } from '../utils/categoryAccents';
import { getCategoryIcon } from '../utils/icons';

type TabKey = 'all' | 'playlists' | 'videos' | 'channels';

export function CategoryPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    data,
    getCategoryById,
    deleteCategory,
    deletePlaylist,
    togglePlaylistFavorite,
    deleteVideo,
    toggleVideoFavorite,
    toggleVideoWatchLater,
    toggleVideoCompleted,
    deleteChannel,
  } = useLearning();

  const category = id ? getCategoryById(id) : undefined;

  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [editCategoryOpen, setEditCategoryOpen] = useState(false);
  const [confirmDeleteCategory, setConfirmDeleteCategory] = useState(false);

  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState<Playlist | null>(null);

  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<Video | null>(null);

  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState<Channel | null>(null);

  const playlists = useMemo(
    () => data.playlists.filter((p) => p.categoryId === id),
    [data.playlists, id]
  );
  const videos = useMemo(
    () => data.videos.filter((v) => v.categoryId === id),
    [data.videos, id]
  );
  const channels = useMemo(
    () => data.channels.filter((c) => c.categoryId === id),
    [data.channels, id]
  );

  if (!category) {
    return (
      <div className="py-10">
        <EmptyState
          icon={ListVideo}
          title="Category not found"
          description="This category may have been deleted or the URL is incorrect."
          action={
            <Link to="/" className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold">
              Back to Dashboard
            </Link>
          }
        />
      </div>
    );
  }

  const Icon = getCategoryIcon(category.icon);
  const accent = getCategoryAccent(category.accent, category.id, category.order);
  const totalCount = playlists.length + videos.length + channels.length;

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: totalCount },
    { key: 'playlists', label: 'Playlists', count: playlists.length },
    { key: 'videos', label: 'Videos', count: videos.length },
    { key: 'channels', label: 'Channels', count: channels.length },
  ];

  return (
    <div className="space-y-6 pb-8">
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${accent.badgeBg} ${accent.badgeText}`}>
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {category.name}
              </h1>
              {category.description && (
                <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {category.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingPlaylist(null);
                setPlaylistModalOpen(true);
              }}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <ListPlus className="h-3.5 w-3.5" />
              Add Playlist
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingVideo(null);
                setVideoModalOpen(true);
              }}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Video
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingChannel(null);
                setChannelModalOpen(true);
              }}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Radio className="h-3.5 w-3.5" />
              Add Channel
            </button>
            <button
              type="button"
              onClick={() => setEditCategoryOpen(true)}
              title="Edit category"
              aria-label="Edit category"
              className="btn-secondary rounded-lg p-1.5 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteCategory(true)}
              title="Delete category"
              aria-label="Delete category"
              className="rounded-lg border p-1.5 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Tabs with Animated Active Underline */}
      <div className="flex items-center gap-1 border-b overflow-x-auto" style={{ borderColor: 'var(--border-subtle)' }}>
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className="relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              {tab.label}
              <span
                className="font-mono-stats rounded-md px-1.5 py-0.5 text-[10px]"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
              >
                {tab.count}
              </span>
              {active && (
                <motion.span
                  layoutId="category-page-tab-underline"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-rose-500"
                />
              )}
            </button>
          );
        })}
      </div>

      {totalCount === 0 && (
        <EmptyState
          icon={Icon}
          title={`Nothing saved in ${category.name} yet`}
          description="Add a YouTube playlist, individual lecture video, or trusted educational channel to start building this learning track."
          action={
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingPlaylist(null);
                  setPlaylistModalOpen(true);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                <ListPlus className="h-3.5 w-3.5" />
                Add Playlist
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingVideo(null);
                  setVideoModalOpen(true);
                }}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Video
              </button>
            </>
          }
        />
      )}

      {(activeTab === 'all' || activeTab === 'playlists') && playlists.length > 0 && (
        <section className="space-y-3">
          {activeTab === 'all' && (
            <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              <ListVideo className="h-4 w-4 text-rose-500" />
              Playlists ({playlists.length})
            </h2>
          )}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
            {playlists.map((playlist) => (
              <PlaylistCard
                key={playlist.id}
                playlist={playlist}
                category={category}
                onToggleFavorite={togglePlaylistFavorite}
                onEdit={(p) => {
                  setEditingPlaylist(p);
                  setPlaylistModalOpen(true);
                }}
                onDelete={(p) => setDeletingPlaylist(p)}
              />
            ))}
          </div>
        </section>
      )}

      {(activeTab === 'all' || activeTab === 'videos') && videos.length > 0 && (
        <section className="space-y-3">
          {activeTab === 'all' && (
            <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              <PlaySquare className="h-4 w-4 text-emerald-500" />
              Videos ({videos.length})
            </h2>
          )}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
            {videos.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                category={category}
                onToggleFavorite={toggleVideoFavorite}
                onToggleWatchLater={toggleVideoWatchLater}
                onToggleCompleted={toggleVideoCompleted}
                onEdit={(v) => {
                  setEditingVideo(v);
                  setVideoModalOpen(true);
                }}
                onDelete={(v) => setDeletingVideo(v)}
              />
            ))}
          </div>
        </section>
      )}

      {(activeTab === 'all' || activeTab === 'channels') && channels.length > 0 && (
        <section className="space-y-3">
          {activeTab === 'all' && (
            <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Radio className="h-4 w-4 text-amber-500" />
              Channels ({channels.length})
            </h2>
          )}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
            {channels.map((channel) => (
              <ChannelCard
                key={channel.id}
                channel={channel}
                category={category}
                onEdit={(ch) => {
                  setEditingChannel(ch);
                  setChannelModalOpen(true);
                }}
                onDelete={(ch) => setDeletingChannel(ch)}
              />
            ))}
          </div>
        </section>
      )}

      <CategoryModal
        isOpen={editCategoryOpen}
        onClose={() => setEditCategoryOpen(false)}
        editingCategory={category}
      />
      <AddPlaylistModal
        isOpen={playlistModalOpen}
        onClose={() => {
          setPlaylistModalOpen(false);
          setEditingPlaylist(null);
        }}
        defaultCategoryId={category.id}
        editingPlaylist={editingPlaylist}
      />
      <AddVideoModal
        isOpen={videoModalOpen}
        onClose={() => {
          setVideoModalOpen(false);
          setEditingVideo(null);
        }}
        defaultCategoryId={category.id}
        editingVideo={editingVideo}
      />
      <ChannelModal
        isOpen={channelModalOpen}
        onClose={() => {
          setChannelModalOpen(false);
          setEditingChannel(null);
        }}
        defaultCategoryId={category.id}
        editingChannel={editingChannel}
      />

      <ConfirmDialog
        isOpen={confirmDeleteCategory}
        onClose={() => setConfirmDeleteCategory(false)}
        onConfirm={() => {
          deleteCategory(category.id);
          navigate('/');
        }}
        title="Delete Category"
        message={`Delete "${category.name}" and all ${totalCount} saved resource(s) inside it?`}
        confirmLabel="Delete"
      />
      <ConfirmDialog
        isOpen={deletingPlaylist !== null}
        onClose={() => setDeletingPlaylist(null)}
        onConfirm={() => {
          if (deletingPlaylist) deletePlaylist(deletingPlaylist.id);
        }}
        title="Remove Playlist"
        message={deletingPlaylist ? `Remove "${deletingPlaylist.title}" from your Learning Hub?` : ''}
        confirmLabel="Remove"
      />
      <ConfirmDialog
        isOpen={deletingVideo !== null}
        onClose={() => setDeletingVideo(null)}
        onConfirm={() => {
          if (deletingVideo) deleteVideo(deletingVideo.id);
        }}
        title="Delete Video"
        message={deletingVideo ? `Delete "${deletingVideo.title}" from your Learning Hub?` : ''}
        confirmLabel="Delete"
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
