import { Keyboard } from 'lucide-react';
import { useLearning } from '../../context/LearningContext';
import { Modal } from './Modal';

const SHORTCUTS = [
  { keys: ['Ctrl / ⌘', 'K'], description: 'Open Command Palette (jump to pages, courses, or actions)' },
  { keys: ['?'], description: 'Open Keyboard Shortcuts guide' },
  { keys: ['Z'], description: 'Toggle Zen Focus Mode inside Video / Playlist Player' },
  { keys: ['←', '→'], description: 'Step backward / forward in Interactive App Tour' },
  { keys: ['Esc'], description: 'Close modals, Command Palette, or exit Zen Focus Mode' },
];

export function ShortcutsModal() {
  const { shortcutsOpen, setShortcutsOpen } = useLearning();

  return (
    <Modal
      isOpen={shortcutsOpen}
      onClose={() => setShortcutsOpen(false)}
      title="Keyboard Shortcuts"
      subtitle="Navigate My Learning Hub rapidly without reaching for the mouse."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs pb-1" style={{ color: 'var(--text-muted)' }}>
          <Keyboard className="h-3.5 w-3.5" />
          <span>Shortcuts work anywhere outside text inputs.</span>
        </div>

        <div className="divide-y rounded-xl border" style={{ borderColor: 'var(--border-subtle)' }}>
          {SHORTCUTS.map((item) => (
            <div
              key={item.description}
              className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs"
            >
              <span style={{ color: 'var(--text-secondary)' }}>{item.description}</span>
              <span className="flex shrink-0 items-center gap-1">
                {item.keys.map((key) => (
                  <kbd
                    key={key}
                    className="font-mono-stats rounded border px-1.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {key}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
