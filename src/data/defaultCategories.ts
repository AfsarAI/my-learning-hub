import type { Category, Settings } from '../types';

export const SCHEMA_VERSION = 6;

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  sidebarCollapsed: false,
  defaultLandingPage: '/',
  displayName: undefined,
  youtubeApiKey: '',
  syncApiKeyToDrive: true,
  syncMode: 'auto',
  syncIntervalMinutes: 5,
  playerPreferences: {
    autoplay: false,
    showRelatedFromCategory: true,
    ambientMode: true,
  },
  onboarding: {
    completedTour: false,
  },
};

export function createDefaultCategories(): Category[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'cat-java-dsa',
      name: 'Java & DSA',
      icon: 'Code2',
      accent: 'amber',
      description: 'Core Java, OOP, Collections Framework, Data Structures, Algorithms, and LeetCode practice.',
      createdAt: now,
      updatedAt: now,
      order: 0,
    },
    {
      id: 'cat-python-backend',
      name: 'Python & Backend',
      icon: 'Terminal',
      accent: 'emerald',
      description: 'Python programming, Flask, Django REST Framework, FastAPI, backend systems, and REST APIs.',
      createdAt: now,
      updatedAt: now,
      order: 1,
    },
    {
      id: 'cat-dbms-sql',
      name: 'DBMS & SQL',
      icon: 'Database',
      accent: 'cyan',
      description: 'Database Management Systems, SQL, PostgreSQL, indexing, transactions, and normalization.',
      createdAt: now,
      updatedAt: now,
      order: 2,
    },
    {
      id: 'cat-ai-ml',
      name: 'AI & Machine Learning',
      icon: 'BrainCircuit',
      accent: 'violet',
      description: 'Machine learning, deep learning, LLMs, RAG, vector databases, and AI agents.',
      createdAt: now,
      updatedAt: now,
      order: 3,
    },
    {
      id: 'cat-web-dev',
      name: 'Web Development',
      icon: 'Globe',
      accent: 'rose',
      description: 'HTML, CSS, JavaScript, React, TypeScript, and modern frontend engineering.',
      createdAt: now,
      updatedAt: now,
      order: 4,
    },
    {
      id: 'cat-cs-fundamentals',
      name: 'Computer Science Fundamentals',
      icon: 'Cpu',
      accent: 'zinc',
      description: 'Operating Systems, Computer Networks, Computer Architecture, and System Design.',
      createdAt: now,
      updatedAt: now,
      order: 5,
    },
  ];
}
