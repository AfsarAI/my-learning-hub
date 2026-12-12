import {
  BookOpen,
  BrainCircuit,
  Code2,
  Compass,
  Cpu,
  Database,
  FolderKanban,
  GitBranch,
  Globe,
  GraduationCap,
  Layers,
  Server,
  Shield,
  Smartphone,
  Sparkles,
  Terminal,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryIconName } from '../types';

export const CATEGORY_ICON_MAP: Record<CategoryIconName, LucideIcon> = {
  Code2,
  Terminal,
  Database,
  BrainCircuit,
  Globe,
  Cpu,
  BookOpen,
  Layers,
  Server,
  Shield,
  Smartphone,
  GitBranch,
  Sparkles,
  FolderKanban,
  GraduationCap,
  Compass,
};

export const CATEGORY_ICON_OPTIONS: { name: CategoryIconName; label: string }[] = [
  { name: 'Code2', label: 'Code' },
  { name: 'Terminal', label: 'Terminal' },
  { name: 'Database', label: 'Database' },
  { name: 'BrainCircuit', label: 'AI / ML' },
  { name: 'Globe', label: 'Web' },
  { name: 'Cpu', label: 'Systems' },
  { name: 'BookOpen', label: 'Reading' },
  { name: 'Layers', label: 'Architecture' },
  { name: 'Server', label: 'Backend' },
  { name: 'Shield', label: 'Security' },
  { name: 'Smartphone', label: 'Mobile' },
  { name: 'GitBranch', label: 'Git / DevOps' },
  { name: 'Sparkles', label: 'Research' },
  { name: 'FolderKanban', label: 'Projects' },
  { name: 'GraduationCap', label: 'Courses' },
  { name: 'Compass', label: 'Explore' },
];

export function getCategoryIcon(iconName: CategoryIconName): LucideIcon {
  return CATEGORY_ICON_MAP[iconName] ?? BookOpen;
}
