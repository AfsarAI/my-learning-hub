import { CheckCircle2, Loader2, Radio, RefreshCw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { resolveAndFetchChannel } from '../../services/youtubeApiService';
import type { Channel, ChannelDetails } from '../../types';
import { formatSubscriberCount, formatCompactCount } from '../../utils/format';
import { normalizeChannelUrl, parseChannelIdentifier } from '../../utils/youtubeUrlParser';
import { CategorySelectWithCreate } from '../common/CategorySelectWithCreate';
import { Modal } from '../common/Modal';

interface ChannelModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategoryId?: string;
  editingChannel?: Channel | null;
}

export function ChannelModal({
  isOpen,
  onClose,
  defaultCategoryId,
  editingChannel,
}: ChannelModalProps) {
  const { sortedCategories, resolvedApi, addChannel, updateChannel } = useLearning();
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [channelUrl, setChannelUrl] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [fetchedMeta, setFetchedMeta] = useState<ChannelDetails | null>(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [error, setError] = useState('');
  const lastFetchedInputRef = useRef<string>('');
  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      lastEditIdRef.current = null;
      return;
    }
    const editId = editingChannel?.id ?? null;
    const justOpened = !wasOpenRef.current;
    const targetChanged = editId !== lastEditIdRef.current;
    wasOpenRef.current = true;
    lastEditIdRef.current = editId;
    if (!justOpened && !targetChanged) return;

    if (editingChannel) {
      setName(editingChannel.name);
      setChannelUrl(editingChannel.channelUrl);
      setCategoryId(editingChannel.categoryId);
      setDescription(editingChannel.description);
      setFetchedMeta(
        editingChannel.channelId
          ? {
              channelId: editingChannel.channelId,
              title: editingChannel.name,
              handle: editingChannel.handle,
              description: editingChannel.description,
              avatarUrl: editingChannel.avatarUrl || '',
              bannerUrl: editingChannel.bannerUrl,
              subscriberCount: editingChannel.subscriberCount,
              videoCount: editingChannel.videoCount,
              uploadsPlaylistId: editingChannel.uploadsPlaylistId,
            }
          : null
      );
      lastFetchedInputRef.current = editingChannel.channelUrl;
    } else {
      setName('');
      setChannelUrl('');
      setCategoryId(defaultCategoryId || sortedCategories[0]?.id || '');
      setDescription('');
      setFetchedMeta(null);
      lastFetchedInputRef.current = '';
    }
    setFetchError('');
    setError('');
    setFetchingMeta(false);
  }, [isOpen, editingChannel, defaultCategoryId, sortedCategories]);

  const parsedIdentifier = parseChannelIdentifier(channelUrl);

  const handleLookupChannel = async (explicitInput?: string, overwriteName = false) => {
    const target = (explicitInput ?? channelUrl).trim();
    if (!target || !resolvedApi.available) return;
    const parsed = parseChannelIdentifier(target);
    if (!parsed) return;

    setFetchingMeta(true);
    setFetchError('');
    try {
      const details = await resolveAndFetchChannel(target, resolvedApi);
      lastFetchedInputRef.current = target;
      setFetchedMeta(details);
      setName((prev) => (overwriteName || !prev.trim() ? details.title : prev));
      setDescription((prev) => (!prev.trim() && details.description ? details.description.slice(0, 260) : prev));
      if (details.handle) {
        setChannelUrl(`https://www.youtube.com/${details.handle}`);
        lastFetchedInputRef.current = `https://www.youtube.com/${details.handle}`;
      }
      if (overwriteName) {
        toast.success(`Synced "${details.title}" from YouTube`);
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Could not fetch channel metadata.');
    } finally {
      setFetchingMeta(false);
    }
  };

  // Auto-resolve metadata smoothly when user pastes a valid channel URL / @handle
  useEffect(() => {
    if (!isOpen || editingChannel || !resolvedApi.available) return;
    const trimmed = channelUrl.trim();
    if (!trimmed || trimmed === lastFetchedInputRef.current) return;
    if (!parseChannelIdentifier(trimmed)) return;

    const timer = window.setTimeout(() => {
      void handleLookupChannel(trimmed, false);
    }, 450);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelUrl, isOpen, editingChannel, resolvedApi]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeChannelUrl(channelUrl);
    if (!normalized) {
      setError('Please enter a valid YouTube channel URL (e.g., https://www.youtube.com/@handle) or @handle.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category.');
      return;
    }

    let meta = fetchedMeta;
    if (!meta && resolvedApi.available && !editingChannel) {
      setFetchingMeta(true);
      try {
        meta = await resolveAndFetchChannel(normalized, resolvedApi);
      } catch {
        // Non-blocking fallback to manual name
      } finally {
        setFetchingMeta(false);
      }
    }

    const finalName = name.trim() || meta?.title || '';
    if (!finalName) {
      setError('Please enter the channel name.');
      return;
    }

    const finalUrl = meta?.handle
      ? `https://www.youtube.com/${meta.handle}`
      : normalized;

    if (editingChannel) {
      updateChannel(editingChannel.id, {
        name: finalName,
        channelUrl: finalUrl,
        categoryId,
        description,
        ...(meta
          ? {
              channelId: meta.channelId,
              handle: meta.handle,
              avatarUrl: meta.avatarUrl || undefined,
              bannerUrl: meta.bannerUrl,
              subscriberCount: meta.subscriberCount,
              videoCount: meta.videoCount,
              uploadsPlaylistId: meta.uploadsPlaylistId,
              lastMetadataSyncAt: new Date().toISOString(),
            }
          : {}),
      });
      onClose();
      return;
    }

    const result = addChannel({
      name: finalName,
      channelUrl: finalUrl,
      categoryId,
      description,
      ...(meta
        ? {
            channelId: meta.channelId,
            handle: meta.handle,
            avatarUrl: meta.avatarUrl || undefined,
            bannerUrl: meta.bannerUrl,
            subscriberCount: meta.subscriberCount,
            videoCount: meta.videoCount,
            uploadsPlaylistId: meta.uploadsPlaylistId,
            lastMetadataSyncAt: new Date().toISOString(),
          }
        : {}),
    });

    if (result.duplicate) {
      setError('This channel is already saved in your Learning Hub.');
      return;
    }

    toast.success(`Channel "${finalName}" saved`);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingChannel ? t.modals.editChannelTitle : t.modals.addChannelTitle}
      subtitle={
        resolvedApi.available
          ? 'Paste a channel link or @handle — logo, stats, and videos load automatically.'
          : 'Save your favorite teachers without seeing noisy home feeds.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 flex items-center justify-between text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            <span>Channel URL, @handle, or ID *</span>
            {resolvedApi.available && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-500">
                <Sparkles className="h-3 w-3" />
                Auto-fills
              </span>
            )}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={channelUrl}
              onChange={(e) => {
                setChannelUrl(e.target.value);
                if (error) setError('');
                if (fetchError) setFetchError('');
              }}
              placeholder="https://www.youtube.com/@codestorywithMIK or @handle"
              autoFocus
              className="input-field flex-1 rounded-lg px-3 py-2 text-sm"
            />
            {resolvedApi.available && parsedIdentifier && (
              <button
                type="button"
                disabled={fetchingMeta}
                onClick={() => void handleLookupChannel(channelUrl, true)}
                className="btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-60"
                title="Sync channel metadata from YouTube"
              >
                {fetchingMeta ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-500" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>{editingChannel ? 'Sync Info' : 'Fetch'}</span>
              </button>
            )}
          </div>
          {fetchError && (
            <p className="mt-1.5 text-[11px] text-amber-500">{fetchError}</p>
          )}
        </div>

        {/* Live Channel Metadata Preview Card */}
        {fetchedMeta && (
          <div
            className="flex items-center gap-3 rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {fetchedMeta.avatarUrl ? (
              <img
                src={fetchedMeta.avatarUrl}
                alt={fetchedMeta.title}
                className="h-11 w-11 shrink-0 rounded-full object-cover border"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            ) : (
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <Radio className="h-4 w-4 text-rose-500" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {fetchedMeta.title}
                </p>
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              </div>
              <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {[
                  fetchedMeta.handle,
                  fetchedMeta.subscriberCount !== undefined
                    ? formatSubscriberCount(fetchedMeta.subscriberCount)
                    : null,
                  fetchedMeta.videoCount !== undefined
                    ? `${formatCompactCount(fetchedMeta.videoCount)} videos`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </p>
            </div>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            Channel Name {resolvedApi.available && !editingChannel ? '(auto-filled or custom)' : '*'}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder={
              resolvedApi.available && !editingChannel
                ? 'Auto-fills from YouTube or type a name...'
                : 'e.g., Khan Academy, Physics Wallah, 3Blue1Brown'
            }
            className="input-field w-full rounded-lg px-3 py-2 text-[15px]"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.modals.categoryLabel}
          </label>
          <CategorySelectWithCreate
            value={categoryId}
            onChange={setCategoryId}
            disabled={fetchingMeta}
            selectAriaLabel="Channel subject"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            Notes (optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Which topics this teacher explains best..."
            className="input-field w-full rounded-lg px-3 py-2 text-[15px] resize-none"
          />
        </div>

        {error && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-500">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={fetchingMeta}
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {fetchingMeta && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {editingChannel ? t.common.saveChanges : t.modals.saveChannelBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}
