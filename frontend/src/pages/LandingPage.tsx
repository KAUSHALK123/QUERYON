import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { QueryonLogo } from '../components/QueryonLogo';
import { useAuth } from '../contexts/AuthContext';

export function LandingPage() {
  const { user } = useAuth();
  const prefersReduced = useReducedMotion();
  const heroRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  const titleScale = useTransform(scrollYProgress, [0, 1], prefersReduced ? [1, 1] : [1, 0.86]);
  const titleY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [0, 48]);
  const glowY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [0, -70]);
  const heroOpacity = useTransform(scrollYProgress, [0, 0.85], prefersReduced ? [1, 1] : [1, 0.25]);

  const primaryCtaTarget = user ? '/app' : '/register';

  return (
    <div className="min-h-screen bg-[#06090F] text-[#F2F4F4] selection:bg-[#D2F45C] selection:text-[#202020]">
      {/* SCENE 1 — FULL-SCREEN CINEMATIC HERO */}
      <section ref={heroRef} className="p-2.5 sm:p-4">
        <div className="relative min-h-[calc(100vh-24px)] rounded-[28px] sm:rounded-[34px] overflow-hidden border border-white/10 bg-[#080D16] flex flex-col justify-between shadow-[0_30px_90px_rgba(0,0,0,0.65)]">
          {/* Atmospheric layered gradients (deep navy + charcoal + crimson glow + subtle teal) */}
          <motion.div
            style={{ y: glowY }}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(68% 58% at 50% 42%, rgba(168, 42, 74, 0.34) 0%, rgba(110, 26, 52, 0.16) 42%, transparent 74%), ' +
                  'radial-gradient(52% 48% at 18% 78%, rgba(37, 139, 135, 0.24) 0%, transparent 70%), ' +
                  'radial-gradient(45% 42% at 84% 22%, rgba(82, 203, 216, 0.14) 0%, transparent 65%), ' +
                  'linear-gradient(180deg, #080D16 0%, #0B0E14 60%, #06090F 100%)',
              }}
            />
            <svg className="absolute inset-0 w-full h-full opacity-[0.06]" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <pattern id="hero-grid" width="48" height="48" patternUnits="userSpaceOnUse">
                  <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="0.7" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#hero-grid)" />
            </svg>
          </motion.div>

          {/* Minimal Top Navigation */}
          <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6">
            <Link to="/" className="flex items-center gap-2.5 group">
              <QueryonLogo className="w-8 h-8" />
              <span className="font-cursive text-2xl font-bold tracking-wide text-white">
                Queryon
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-7 text-xs font-semibold uppercase tracking-[0.14em] text-white/70">
              <a href="#scene-upload" className="hover:text-white transition-colors">
                Workflow
              </a>
              <a href="#scene-visualize" className="hover:text-white transition-colors">
                Visuals
              </a>
              <a href="#scene-talk" className="hover:text-white transition-colors">
                Assistant
              </a>
              <a href="#scene-trust" className="hover:text-white transition-colors">
                Trust
              </a>
            </nav>

            <div className="flex items-center gap-2.5">
              {user ? (
                <Link
                  to="/app"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition"
                >
                  Open workspace
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-white/85 hover:text-white hover:bg-white/10 transition"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition"
                  >
                    Get started
                  </Link>
                </>
              )}
            </div>
          </header>

          {/* Massive Centered QUERYON Typography */}
          <motion.div
            style={{ scale: titleScale, y: titleY, opacity: heroOpacity }}
            className="relative z-10 flex flex-col items-center text-center px-6 py-12"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/15 bg-white/[0.04] text-[11px] font-semibold uppercase tracking-[0.18em] text-[#80DDE2] mb-6">
              Deterministic Analytics · Hybrid AI
            </div>

            <h1
              className="font-display font-extrabold uppercase tracking-[-0.04em] leading-[0.88] select-none bg-gradient-to-b from-white via-[#E8EFF1] to-[#8DA2AA] bg-clip-text text-transparent drop-shadow-[0_18px_45px_rgba(0,0,0,0.6)]"
              style={{ fontSize: 'clamp(3.6rem, 13vw, 11.5rem)' }}
            >
              QUERYON
            </h1>

            <p className="mt-6 text-lg sm:text-2xl font-semibold tracking-tight text-white/95 max-w-2xl">
              Your data. Your questions. Real answers.
            </p>
            <p className="mt-2.5 text-sm sm:text-base text-white/65 max-w-xl leading-relaxed">
              Turn raw CSV datasets into meaningful insights, interactive visualizations, and
              trustworthy SQL-verified analysis.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link
                to={primaryCtaTarget}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl text-sm font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition shadow-[0_10px_30px_rgba(210,244,92,0.22)]"
              >
                Start analyzing
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#scene-upload"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl text-sm font-semibold border border-white/20 bg-white/[0.05] text-white hover:bg-white/10 transition"
              >
                Explore Queryon
              </a>
            </div>
          </motion.div>

          {/* Bottom Scroll Indicator */}
          <div className="relative z-10 flex items-center justify-between px-6 sm:px-10 pb-6 text-xs text-white/50">
            <span>DuckDB · Pandas · Hybrid NLP</span>
            <a
              href="#scene-upload"
              className="inline-flex items-center gap-1.5 hover:text-white/90 transition"
            >
              <span>Scroll to explore</span>
              <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
            </a>
            <span className="hidden sm:inline">Zero fabricated numbers</span>
          </div>
        </div>
      </section>

      {/* SCENE 2 — UPLOAD YOUR DATA */}
      <section id="scene-upload" className="max-w-6xl mx-auto px-6 py-24">
        <div className="grid md:grid-cols-2 gap-10 items-center">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#52CBD8]">
              01 · Upload your data
            </span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              From raw CSV files to typed schemas in seconds.
            </h2>
            <p className="mt-4 text-sm sm:text-base text-white/65 leading-relaxed">
              Upload one or multiple CSV files with encoding, duplicate-header, and leading-zero
              preservation checks. QUERYON profiles numeric, categorical, datetime, boolean, and
              identifier columns automatically.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-white/80">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#D2F45C]" />
                Preserves leading zeros (e.g. ZIP codes) and flags currency text
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#D2F45C]" />
                Detects missing values, duplicate rows, and 1.5x IQR outliers
              </li>
            </ul>
          </div>

          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.45 }}
            className="rounded-[24px] border border-white/10 bg-[#0E1420] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
              <div className="flex items-center gap-2 text-xs font-semibold text-white/90">
                <FileSpreadsheet className="w-4 h-4 text-[#52CBD8]" />
                sales_data.csv
              </div>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#D2F45C]/15 text-[#D2F45C] font-semibold">
                Profiled · 5 columns
              </span>
            </div>
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="text-white/50 border-b border-white/10">
                    <th className="py-2 pr-3">date <span className="text-[10px] text-[#52CBD8]">datetime</span></th>
                    <th className="py-2 pr-3">region <span className="text-[10px] text-[#B3A5ED]">category</span></th>
                    <th className="py-2 pr-3">product <span className="text-[10px] text-[#B3A5ED]">category</span></th>
                    <th className="py-2 text-right">revenue <span className="text-[10px] text-[#D2F45C]">numeric</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-white/85 tabular-nums">
                  <tr><td className="py-2 pr-3">2025-01-14</td><td className="py-2 pr-3">North</td><td className="py-2 pr-3">Laptop</td><td className="py-2 text-right">$12,400</td></tr>
                  <tr><td className="py-2 pr-3">2025-02-03</td><td className="py-2 pr-3">South</td><td className="py-2 pr-3">Monitor</td><td className="py-2 text-right">$6,850</td></tr>
                  <tr><td className="py-2 pr-3">2025-02-19</td><td className="py-2 pr-3">West</td><td className="py-2 pr-3">Tablet</td><td className="py-2 text-right">$9,120</td></tr>
                </tbody>
              </table>
            </div>
          </motion.div>
        </div>
      </section>

      {/* SCENE 3 — VISUALIZE YOUR DATA (Flux-inspired preview) */}
      <section id="scene-visualize" className="max-w-6xl mx-auto px-6 py-20">
        <div className="rounded-[30px] bg-[#F2F2EF] text-[#202020] p-7 sm:p-10 shadow-2xl">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#258B87]">
                02 · Visualize your data
              </span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight">
                Interactive Chart Studio & adaptive dashboards.
              </h2>
            </div>
            <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-[#202020] text-[#D2F45C]">
              Bar · Line · Pie · Scatter (500-pt cap)
            </span>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            <div className="md:col-span-2 rounded-[22px] bg-white p-6 border border-black/5">
              <div className="flex items-center justify-between mb-5">
                <span className="text-sm font-bold">Illustrative Revenue by Region</span>
                <BarChart3 className="w-4 h-4 text-[#686D70]" />
              </div>
              <div className="h-40 flex items-end gap-4 px-2">
                {[
                  { label: 'North', h: '88%', color: '#D2F45C', val: '$48.2k' },
                  { label: 'West', h: '68%', color: '#B3A5ED', val: '$37.1k' },
                  { label: 'East', h: '56%', color: '#52CBD8', val: '$30.4k' },
                  { label: 'South', h: '44%', color: '#258B87', val: '$24.0k' },
                ].map((bar) => (
                  <div key={bar.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <span className="text-[11px] font-bold tabular-nums text-[#202020]">{bar.val}</span>
                    <div
                      className="w-full rounded-t-xl transition-all"
                      style={{ height: bar.h, backgroundColor: bar.color }}
                    />
                    <span className="text-xs font-semibold text-[#686D70]">{bar.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[22px] bg-[#202020] text-white p-6 flex flex-col justify-between">
              <div>
                <span className="text-xs uppercase tracking-wider text-white/50">Drag & Drop Studio</span>
                <p className="mt-2 text-lg font-bold leading-snug">
                  Searchable fields, X/Y/Filter drop zones, and cross-filtering.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                {['region', 'revenue', 'date', 'product'].map((col) => (
                  <span
                    key={col}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white/10 text-white/90"
                  >
                    {col}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 4 — TALK TO YOUR DATA */}
      <section id="scene-talk" className="max-w-6xl mx-auto px-6 py-20">
        <div className="grid md:grid-cols-2 gap-10 items-center">
          <div className="order-2 md:order-1 rounded-[24px] border border-white/10 bg-[#0E1420] p-6 space-y-4">
            <div className="text-[11px] uppercase tracking-wider text-white/45">
              Illustrative preview · sample_data/sales_data.csv
            </div>
            <div className="flex justify-end">
              <div className="px-4 py-2.5 rounded-2xl bg-[#D2F45C] text-[#202020] text-sm font-semibold max-w-xs">
                Which region generated the highest revenue?
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#52CBD8] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  Deterministic SQL · 0 LLM calls
                </span>
                <span className="text-[11px] text-white/45">DuckDB</span>
              </div>
              <p className="text-sm text-white/90 leading-relaxed">
                <strong>North</strong> generated the highest total revenue, grouped across all rows
                with non-null revenue values.
              </p>
              <pre className="text-[11px] bg-black/40 rounded-xl p-2.5 text-[#80DDE2] overflow-x-auto">
                SELECT "region", SUM("revenue") AS aggregated_value FROM dataset GROUP BY "region" ORDER BY aggregated_value DESC LIMIT 1
              </pre>
            </div>
          </div>

          <div className="order-1 md:order-2">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#B3A5ED]">
              03 · Talk to your data
            </span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Conversational analytics backed by real SQL.
            </h2>
            <p className="mt-4 text-sm sm:text-base text-white/65 leading-relaxed">
              Ask follow-up questions in plain English. Simple aggregations, filters, and
              chart requests run deterministically in milliseconds; complex phrasing routes to a
              validated structured LLM planner.
            </p>
          </div>
        </div>
      </section>

      {/* SCENE 5 — INTELLIGENCE YOU CAN TRUST */}
      <section id="scene-trust" className="max-w-6xl mx-auto px-6 py-20">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#D2F45C]">
            04 · Intelligence you can trust
          </span>
          <h2 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Built for accuracy, auditability, and role security.
          </h2>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              icon: Sparkles,
              title: 'Hybrid NLP Engine',
              desc: 'Rule-based parser + RapidFuzz column matching resolves standard questions with 0 LLM calls.',
            },
            {
              icon: Database,
              title: 'Deterministic Calculations',
              desc: 'All totals, averages, correlations, and IQR anomalies are computed by DuckDB and Pandas.',
            },
            {
              icon: ShieldCheck,
              title: 'Analytical Provenance',
              desc: 'Every response includes the executed SQL, bound parameters, active scope, and assumptions.',
            },
            {
              icon: Lock,
              title: 'Role-Based Access Control',
              desc: 'Backend-enforced Admin, Analyst, and Viewer permissions with strict dataset ownership.',
            },
            {
              icon: FileSpreadsheet,
              title: 'Data Quality & Anomalies',
              desc: 'Flags missing cells, duplicate rows, inconsistent currency strings, and 1.5x IQR outliers.',
            },
            {
              icon: BarChart3,
              title: 'Conversation Context',
              desc: 'Dataset-scoped memory supports follow-ups like "Compare it with France" or "Show as pie chart".',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-[22px] border border-white/10 bg-[#0D131E] p-6 hover:border-white/20 transition"
              >
                <div className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-center justify-center text-[#D2F45C] mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-white">{card.title}</h3>
                <p className="mt-2 text-sm text-white/60 leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SCENE 6 — FINAL CTA & FOOTER */}
      <footer className="max-w-6xl mx-auto px-6 pt-10 pb-16">
        <div className="rounded-[28px] border border-white/10 bg-gradient-to-br from-[#0F1724] via-[#0B101A] to-[#1A1018] p-8 sm:p-12 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              Ready to explore your datasets?
            </h2>
            <p className="mt-2 text-sm text-white/65">
              Sign in or create an Analyst account to launch your conversational workspace.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/login"
              className="px-5 py-3 rounded-xl text-sm font-semibold border border-white/20 text-white hover:bg-white/10 transition"
            >
              Sign in
            </Link>
            <Link
              to={primaryCtaTarget}
              className="px-5 py-3 rounded-xl text-sm font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition"
            >
              Get started
            </Link>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-xs text-white/45">
          <div className="flex items-center gap-2">
            <QueryonLogo className="w-5 h-5" />
            <span className="font-cursive text-base text-white/80">Queryon</span>
            <span>· AI-Powered Data Analyst</span>
          </div>
          <span>DuckDB · Pandas · FastAPI · React</span>
        </div>
      </footer>
    </div>
  );
}
