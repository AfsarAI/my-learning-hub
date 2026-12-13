import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  Cloud,
  EyeOff,
  Flame,
  FolderKanban,
  MonitorPlay,
  Shield,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export function LayerByLayerShowcase() {
  const { t } = useLanguage();

  const layers = [
    {
      num: '01',
      tag: t.auth.layer1Tag,
      title: t.auth.layer1Title,
      desc: t.auth.layer1Desc,
      preview: t.auth.layer1Preview,
      icon: Shield,
      accentHex: '#f43f5e',
      badgeClass: 'text-rose-500 border-rose-500/30 bg-rose-500/10',
      nodeClass: 'bg-rose-600 text-white shadow-[0_0_20px_rgba(244,63,94,0.4)]',
      visual: (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 line-through opacity-60"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
          >
            <EyeOff className="h-3 w-3" />
            Shorts &amp; Feeds
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 line-through opacity-60"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
          >
            Up-Next Traps
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 font-medium text-emerald-500">
            <CheckCircle2 className="h-3 w-3" />
            {t.auth.layer1Preview}
          </span>
        </div>
      ),
    },
    {
      num: '02',
      tag: t.auth.layer2Tag,
      title: t.auth.layer2Title,
      desc: t.auth.layer2Desc,
      preview: t.auth.layer2Preview,
      icon: FolderKanban,
      accentHex: '#0ea5e9',
      badgeClass: 'text-sky-500 border-sky-500/30 bg-sky-500/10',
      nodeClass: 'bg-sky-600 text-white shadow-[0_0_20px_rgba(14,165,233,0.35)]',
      visual: (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
          {['Class 10 Science', 'JEE Physics', 'DSA', 'Design'].map((topic) => (
            <span
              key={topic}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
              {topic}
            </span>
          ))}
        </div>
      ),
    },
    {
      num: '03',
      tag: t.auth.layer3Tag,
      title: t.auth.layer3Title,
      desc: t.auth.layer3Desc,
      preview: t.auth.layer3Preview,
      icon: MonitorPlay,
      accentHex: '#f59e0b',
      badgeClass: 'text-amber-500 border-amber-500/30 bg-amber-500/10',
      nodeClass: 'bg-amber-500 text-zinc-950 shadow-[0_0_20px_rgba(245,158,11,0.35)]',
      visual: (
        <div
          className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
          }}
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-500">
            <Clock className="h-3.5 w-3.5" />
            Resume 12:34 (-5s)
          </span>
          <div className="flex-1 min-w-[90px] max-w-[180px] h-1.5 rounded-full overflow-hidden bg-zinc-500/20">
            <div className="h-full w-3/5 rounded-full bg-amber-500" />
          </div>
          <span className="font-mono-stats text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {t.auth.layer3Preview}
          </span>
        </div>
      ),
    },
    {
      num: '04',
      tag: t.auth.layer4Tag,
      title: t.auth.layer4Title,
      desc: t.auth.layer4Desc,
      preview: t.auth.layer4Preview,
      icon: Flame,
      accentHex: '#10b981',
      badgeClass: 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10',
      nodeClass: 'bg-emerald-600 text-white shadow-[0_0_20px_rgba(16,185,129,0.35)]',
      visual: (
        <div
          className="mt-1 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
          }}
        >
          <div className="flex items-center gap-1" aria-hidden="true">
            {[1, 3, 2, 4, 4, 2, 3, 4, 4].map((level, idx) => (
              <span
                key={idx}
                className={`h-3 w-3 rounded-[3px] ${
                  level === 4
                    ? 'bg-emerald-500'
                    : level === 3
                      ? 'bg-emerald-500/70'
                      : level === 2
                        ? 'bg-emerald-500/45'
                        : 'bg-emerald-500/20'
                }`}
              />
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-500">
            <Cloud className="h-3.5 w-3.5" />
            {t.auth.layer4Preview}
          </span>
        </div>
      ),
    },
  ];

  const comparisonRows = [
    { yt: t.auth.compareRow1Yt, mlh: t.auth.compareRow1Mlh },
    { yt: t.auth.compareRow2Yt, mlh: t.auth.compareRow2Mlh },
    { yt: t.auth.compareRow3Yt, mlh: t.auth.compareRow3Mlh },
    { yt: t.auth.compareRow4Yt, mlh: t.auth.compareRow4Mlh },
  ];

  const howItWorksSteps = [
    { num: '1', label: t.auth.step1Title },
    { num: '2', label: t.auth.step2Title },
    { num: '3', label: t.auth.step3Title },
  ];

  return (
    <div data-testid="auth-showcase" className="space-y-10">
      {/* Layer-by-Layer Learning Progressive Architecture */}
      <section className="space-y-6">
        <div className="space-y-1.5">
          <h2
            className="text-2xl sm:text-3xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {t.auth.layersHeading}
          </h2>
          <p
            className="text-[15px] sm:text-base leading-relaxed max-w-2xl"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t.auth.layersSub}
          </p>
        </div>

        <div className="relative pl-8 sm:pl-10 space-y-5">
          {/* Vertical Progress Spine */}
          <div
            aria-hidden="true"
            className="absolute left-3.5 sm:left-4 top-4 bottom-4 w-0.5 rounded-full"
            style={{
              background:
                'linear-gradient(180deg, rgba(244,63,94,0.8) 0%, rgba(14,165,233,0.7) 36%, rgba(245,158,11,0.7) 70%, rgba(16,185,129,0.85) 100%)',
            }}
          />

          {layers.map((layer, index) => {
            const Icon = layer.icon;
            return (
              <motion.article
                key={layer.num}
                data-testid={`learning-layer-${layer.num}`}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
                className="relative group"
              >
                {/* Layer Number Node on Spine */}
                <span
                  className={`font-mono-stats absolute -left-8 sm:-left-10 top-5 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full text-xs font-bold ring-4 transition-transform duration-200 group-hover:scale-110 ${layer.nodeClass}`}
                  style={{
                    '--tw-ring-color': 'var(--bg-canvas)',
                  } as React.CSSProperties}
                >
                  {layer.num}
                </span>

                {/* Stacked 3D-feel Glass Layer Slice */}
                <div
                  className="surface-card-hover relative overflow-hidden rounded-2xl p-5 sm:p-6 space-y-3 backdrop-blur-md"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
                    backgroundImage: `radial-gradient(circle at 96% 12%, ${layer.accentHex}16, transparent 52%)`,
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-mono-stats inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${layer.badgeClass}`}
                    >
                      <Icon className="h-3 w-3" />
                      {layer.tag}
                    </span>
                  </div>

                  <h3
                    className="text-lg sm:text-xl font-bold tracking-tight leading-snug"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {layer.title}
                  </h3>

                  <p
                    className="text-[15px] sm:text-base leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {layer.desc}
                  </p>

                  {layer.visual}
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>

      {/* Scannable YouTube vs. My Learning Hub Reality Check */}
      <section
        className="surface-card rounded-2xl overflow-hidden backdrop-blur-md"
        style={{ backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)' }}
      >
        <div
          className="px-5 py-4 border-b"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'color-mix(in srgb, var(--bg-elevated) 85%, transparent)',
          }}
        >
          <h2
            className="text-lg font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {t.auth.compareTitle}
          </h2>
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 text-xs font-semibold uppercase tracking-wider"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="flex items-center gap-1.5 px-5 py-3"
              style={{ color: 'var(--text-muted)' }}
            >
              <XCircle className="h-3.5 w-3.5 text-rose-500/80 shrink-0" />
              <span>{t.auth.compareYtHeader}</span>
            </div>
            <div
              className="hidden sm:flex items-center gap-1.5 px-5 py-3 border-l text-emerald-500"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'rgba(16, 185, 129, 0.07)',
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{t.auth.compareMlhHeader}</span>
            </div>
          </div>

          {comparisonRows.map((row) => (
            <div
              key={row.mlh}
              className="grid grid-cols-1 sm:grid-cols-2 text-sm sm:text-[15px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div
                className="flex items-start gap-2.5 px-5 py-3.5"
                style={{ color: 'var(--text-muted)' }}
              >
                <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500/70" />
                <div>
                  <span className="block sm:hidden text-[10px] font-semibold uppercase tracking-wider opacity-75">
                    {t.auth.compareYtHeader}
                  </span>
                  <span>{row.yt}</span>
                </div>
              </div>
              <div
                className="flex items-start gap-2.5 px-5 py-3.5 sm:border-l font-medium"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'rgba(16, 185, 129, 0.05)',
                  color: 'var(--text-primary)',
                }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                <div>
                  <span className="block sm:hidden text-[10px] font-semibold uppercase tracking-wider text-emerald-500">
                    {t.auth.compareMlhHeader}
                  </span>
                  <span>{row.mlh}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Compact 30-Second Start Strip */}
      <section className="space-y-3.5">
        <h2
          className="font-mono-stats text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          {t.auth.stepsTitle}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {howItWorksSteps.map((step) => (
            <div
              key={step.num}
              className="surface-card flex items-start gap-3 rounded-xl p-4 backdrop-blur-md"
              style={{ backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)' }}
            >
              <span className="font-mono-stats flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white">
                {step.num}
              </span>
              <p
                className="text-sm sm:text-[15px] font-medium leading-snug"
                style={{ color: 'var(--text-primary)' }}
              >
                {step.label}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
