import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useLearning } from '../../context/LearningContext';
import type { Channel } from '../../types';
import { normalizeChannelUrl } from '../../utils/youtubeUrlParser';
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
  const { sortedCategories, addChannel, updateChannel } = useLearning();
  const [name, setName] = useState('');
  const [channelUrl, setChannelUrl] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingChannel) {
      setName(editingChannel.name);
      setChannelUrl(editingChannel.channelUrl);
      setCategoryId(editingChannel.categoryId);
      setDescription(editingChannel.description);
    } else {
      setName('');
      setChannelUrl('');
      setCategoryId(defaultCategoryId || sortedCategories[0]?.id || '');
      setDescription('');
    }
    setError('');
  }, [isOpen, editingChannel, defaultCategoryId, sortedCategories]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter the channel name.');
      return;
    }
    const normalized = normalizeChannelUrl(channelUrl);
    if (!normalized) {
      setError('Please enter a valid YouTube channel URL (e.g., https://www.youtube.com/@handle).');
      return;
    }
    if (!categoryId) {
      setError('Please select a category.');
      return;
    }

    if (editingChannel) {
      updateChannel(editingChannel.id, {
        name,
        channelUrl: normalized,
        categoryId,
        description,
      });
      onClose();
      return;
    }

    const result = addChannel({
      name,
      channelUrl: normalized,
      categoryId,
      description,
    });

    if (result.duplicate) {
      setError('This channel is already saved in your Learning Hub.');
      return;
    }

    toast.success(`Channel "${name.trim()}" saved`);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingChannel ? 'Edit Channel' : 'Add YouTube Channel'}
      subtitle="Save trusted educational channels without subscribing to noisy feeds."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Channel Name *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g., Kunal Kushwaha, Abdul Bari, 3Blue1Brown"
            autoFocus
            className="input-field w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Channel URL or @handle *
          </label>
          <input
            type="text"
            value={channelUrl}
            onChange={(e) => {
              setChannelUrl(e.target.value);
              if (error) setError('');
            }}
            placeholder="https://www.youtube.com/@channelname"
            className="input-field w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Category *
          </label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="input-field w-full rounded-lg px-3 py-2 text-sm"
          >
            {sortedCategories.length === 0 && <option value="">No categories available</option>}
            {sortedCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Description (optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="What subjects this channel teaches best..."
            className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none"
          />
        </div>

        {error && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            {editingChannel ? 'Save Changes' : 'Save Channel'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
