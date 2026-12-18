import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowDown, ArrowRight, BarChart3, Cpu, MessageSquare, ShieldCheck } from 'lucide-react';
import { MatrixHeroCanvas } from '../components/MatrixHeroCanvas';
import { QueryonLogo } from '../components/QueryonLogo';
import { useAuth } from '../contexts/AuthContext';

export function LandingPage() {
  const { user, signOut } = useAuth();
  const prefersReduced = useReducedMotion();
  const heroRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  const titleScale = useTransform(scrollYProgress, [0, 1], prefersReduced ? [1, 1] : [1, 0.94]);
  const titleY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [0, 22]);
  const glowY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [0, -32]);

  const primaryCtaTarget = user ? '/app' : '/register';

  return (
    <div className="min-h-screen bg-[#06090F] text-[#F2F4F4] selection:bg-[#D2F45C] selection:text-[#202020]">
      {/* SECTION 1 — FULL-SCREEN CINEMATIC HERO */}
      <section className="p-2.5 sm:p-4">
        <div
          ref={heroRef}
          className="relative min-h-[calc(100vh-24px)] rounded-[28px] sm:rounded-[34px] overflow-hidden border border-white/10 bg-[#080D16] flex flex-col justify-between shadow-[0_30px_90px_rgba(0,0,0,0.65)]"
        >
          {/* Atmospheric deep navy/charcoal + crimson + subtle teal glow */}
          <motion.div
            style={{ y: glowY }}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(66% 56% at 50% 44%, rgba(168, 42, 74, 0.36) 0%, rgba(110, 26, 52, 0.16) 44%, transparent 74%), ' +
                  'radial-gradient(50% 46% at 16% 80%, rgba(37, 139, 135, 0.24) 0%, transparent 70%), ' +
                  'radial-gradient(45% 40% at 86% 20%, rgba(82, 203, 216, 0.14) 0%, transparent 65%), ' +
                  'linear-gradient(180deg, #080D16 0%, #0B0E14 60%, #06090F 100%)',
              }}
            />
          </motion.div>

          {/* Interactive 10px Micro-Tile 3D Matrix Canvas */}
          <MatrixHeroCanvas containerRef={heroRef} />

          {/* Minimal Top Navigation */}
          <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6">
            <Link to="/" className="flex items-center gap-2.5">
              <QueryonLogo className="w-8 h-8" />
              <span className="font-cursive text-2xl font-bold text-white">Queryon</span>
            </Link>

            <div className="flex items-center gap-2.5">
              {user ? (
                <div className="flex items-center gap-2">
                  <Link
                    to="/app"
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition"
                  >
                    Open workspace
                  </Link>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white/80 hover:text-white border border-white/15 bg-white/5 hover:bg-white/10 transition cursor-pointer"
                  >
                    Sign out
                  </button>
                </div>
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

          {/* Massive Centered Connected-Script Queryon Wordmark */}
          <motion.div
            style={{ scale: titleScale, y: titleY }}
            className="relative z-10 flex flex-col items-center text-center px-6 py-10"
          >
            <div className="relative inline-block">
              <h1
                className="font-script font-normal leading-[0.95] select-none text-white drop-shadow-[0_18px_45px_rgba(0,0,0,0.65)] px-4"
                style={{ fontSize: 'clamp(4.8rem, 15vw, 12rem)' }}
              >
                Queryon
              </h1>
              <svg
                viewBox="0 0 420 22"
                className="w-[72%] mx-auto -mt-2 opacity-80"
                aria-hidden="true"
              >
                <path
                  d="M 8 15 Q 210 2 412 12"
                  fill="none"
                  stroke="#D2F45C"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <p className="mt-6 text-xl sm:text-2xl font-bold tracking-tight text-white/95">
              Ask. Analyze. Understand.
            </p>
            <p className="mt-2 text-sm sm:text-base text-white/65 max-w-lg">
              Turn your data into meaningful insights and trustworthy answers.
            </p>

            <div className="mt-8">
              <Link
                to={primaryCtaTarget}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition shadow-[0_12px_32px_rgba(210,244,92,0.22)]"
              >
                Start analyzing
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.div>

          {/* Subtle Scroll Indicator */}
          <div className="relative z-10 flex items-center justify-center pb-6 text-xs text-white/50">
            <a
              href="#product-showcase"
              className="inline-flex items-center gap-1.5 hover:text-white/90 transition"
            >
              <span>Scroll to explore</span>
              <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
            </a>
          </div>
        </div>
      </section>

      {/* SECTION 2 — COMPLETE PRODUCT SHOWCASE */}
      <section id="product-showcase" className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5 }}
          className="rounded-[30px] bg-[#F2F2EF] text-[#202020] p-6 sm:p-10 shadow-2xl space-y-8"
        >
          {/* Short Introduction */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#258B87]">
                QUERYON Workspace
              </span>
              <h2 className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight">
                Conversational analytics powered by real SQL and Pandas.
              </h2>
            </div>
            <div className="flex items-center gap-2.5">
              <Link
                to="/login"
                className="px-4 py-2.5 rounded-xl text-xs font-bold border border-black/15 hover:bg-black/5 transition"
              >
                Sign in
              </Link>
              <Link
                to={primaryCtaTarget}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#202020] text-[#D2F45C] hover:opacity-90 transition"
              >
                Start analyzing
              </Link>
            </div>
          </div>

          {/* Faithful Product Workspace Preview */}
          <div className="rounded-[24px] overflow-hidden border border-black/10 bg-white shadow-lg grid md:grid-cols-[210px_1fr]">
            {/* Mini Dark Charcoal Sidebar */}
            <div className="bg-[#202020] text-white p-4 hidden md:flex flex-col justify-between text-xs">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <QueryonLogo className="w-6 h-6" />
                  <span className="font-cursive text-lg font-bold">Queryon</span>
                </div>
                <div className="rounded-lg bg-[#D2F45C] text-[#202020] font-bold px-3 py-1.5 text-center">
                  + New analysis
                </div>
                <div className="pt-2 space-y-1 text-white/70">
                  <div className="font-semibold text-white">My analyses</div>
                  <div className="pl-2 text-[11px] text-[#D2F45C]">• Sales Q4 Review</div>
                  <div className="pl-4 text-[10px] text-white/50">Top region revenue</div>
                  <div className="pl-4 text-[10px] text-white/50">Monthly trends</div>
                </div>
              </div>
              <div className="text-[10px] text-white/45">Role-based access · SQLite</div>
            </div>

            {/* Mini Centered Conversation + Chart Preview */}
            <div className="p-5 sm:p-7 bg-[#F7F7F4] space-y-4">
              <div className="max-w-xl mx-auto space-y-3">
                <div className="flex justify-end">
                  <div className="rounded-2xl bg-[#202020] text-white px-4 py-2 text-xs font-semibold">
                    Which region generated the highest revenue?
                  </div>
                </div>
                <div className="space-y-2 text-xs text-[#202020]">
                  <div className="inline-flex items-center gap-2 font-bold text-[#258B87]">
                    Deterministic DuckDB SQL · 0 LLM calls
                  </div>
                  <p className="text-sm leading-relaxed">
                    <strong>North</strong> generated the highest total revenue across all valid rows.
                  </p>
                  <div className="rounded-2xl bg-white border border-black/5 p-4">
                    <div className="h-24 flex items-end gap-3">
                      {[
                        { l: 'North', h: '90%', c: '#258B87' },
                        { l: 'West', h: '68%', c: '#6574D8' },
                        { l: 'East', h: '55%', c: '#52CBD8' },
                        { l: 'South', h: '42%', c: '#B3A5ED' },
                      ].map((b) => (
                        <div key={b.l} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <div className="w-full rounded-t-lg" style={{ height: b.h, background: b.c }} />
                          <span className="text-[10px] font-semibold text-[#686D70]">{b.l}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-black/10 px-3.5 py-2 text-xs text-[#686D70] flex items-center justify-between">
                  <span>Ask anything about your data...</span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#202020] text-[#D2F45C] font-bold text-[10px]">
                    Smart · DuckDB
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Four Concise Capability Highlights */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: MessageSquare,
                title: 'Conversational analysis',
                desc: 'Ask follow-up questions in plain English with dataset-scoped memory.',
              },
              {
                icon: BarChart3,
                title: 'Interactive visuals',
                desc: 'Inline Bar, Line, Pie, and Scatter charts plus drag-and-drop Chart Studio.',
              },
              {
                icon: ShieldCheck,
                title: 'Explainable answers',
                desc: 'Inspect executed DuckDB SQL, equivalent Pandas code, and Query Plans.',
              },
              {
                icon: Cpu,
                title: 'Cost-aware AI',
                desc: 'Deterministic NLP resolves standard queries first with 0 external LLM calls.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl bg-white border border-black/5 p-4"
                >
                  <Icon className="w-4 h-4 text-[#258B87] mb-2" />
                  <h3 className="text-sm font-bold">{item.title}</h3>
                  <p className="mt-1 text-xs text-[#686D70] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>

          {/* Minimal Footer */}
          <footer className="pt-4 border-t border-black/10 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#686D70]">
            <div className="flex items-center gap-2">
              <QueryonLogo className="w-4 h-4" />
              <span className="font-cursive text-sm font-bold text-[#202020]">Queryon</span>
              <span>· Built by Kaushal K</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="mailto:kaushalk123000@gmail.com"
                className="hover:text-[#202020] transition"
              >
                kaushalk123000@gmail.com
              </a>
              <span>·</span>
              <a
                href="https://github.com/KAUSHALK123/QUERYON"
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#202020] transition"
              >
                GitHub
              </a>
              <span>·</span>
              <a
                href={typeof window !== 'undefined' ? window.location.origin : '/'}
                className="hover:text-[#202020] transition"
              >
                {typeof window !== 'undefined'
                  ? window.location.host
                  : 'queryon.vercel.app'}
              </a>
            </div>
          </footer>
        </motion.div>
      </section>
    </div>
  );
}
