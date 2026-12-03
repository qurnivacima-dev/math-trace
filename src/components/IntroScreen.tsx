import React, { useEffect } from 'react';

interface IntroScreenProps {
  onEnded: () => void;
  theme: 'dark' | 'light';
}

export const IntroScreen: React.FC<IntroScreenProps> = ({ onEnded, theme }) => {
  useEffect(() => {
    const timer = window.setTimeout(onEnded, 6500);
    return () => window.clearTimeout(timer);
  }, [onEnded]);

  return (
    <main data-theme={theme} className="mathtrace-intro fixed inset-0 z-[100] flex min-h-screen items-center justify-center overflow-hidden px-5">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="intro-grid absolute inset-0 opacity-60" />
        <div className="intro-glow absolute left-1/2 top-1/2 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[100px]" />
        <div className="intro-orbit absolute left-1/2 top-1/2 h-[min(82vw,680px)] w-[min(82vw,680px)] -translate-x-1/2 -translate-y-1/2 rounded-full border" />
        <div className="intro-orbit intro-orbit-reverse absolute left-1/2 top-1/2 h-[min(64vw,520px)] w-[min(64vw,520px)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed" />
        <div className="intro-orbit-dot absolute left-[calc(50%+min(41vw,340px))] top-1/2 h-2 w-2 rounded-full" />
      </div>

      <section className="relative z-10 flex w-full max-w-3xl flex-col items-center text-center">
        <div className="intro-logo-stage relative mb-3 flex h-[min(36vh,250px)] w-[min(72vw,320px)] items-center justify-center sm:mb-4">
          <div className="intro-logo-halo absolute h-[76%] w-[76%] rounded-full blur-3xl" />
          <div className="intro-logo-panel relative h-full w-full overflow-hidden rounded-[1.75rem]">
            <img
              src="/assets/mathtrace-logo.jpeg"
              alt="Logo MATH:TRACE"
              className="intro-logo-art relative h-full w-full object-contain"
            />
          </div>
          <div aria-hidden="true" className="intro-logo-scan absolute inset-x-[12%] top-[12%] h-px" />
          <span aria-hidden="true" className="intro-point intro-point-blue absolute left-[8%] top-[22%] h-1.5 w-1.5 rounded-full" />
          <span aria-hidden="true" className="intro-point intro-point-green absolute bottom-[18%] right-[8%] h-1 w-1 rounded-full" />
        </div>

        <h1 className="intro-copy intro-copy-delay-2 intro-heading font-display text-2xl font-semibold leading-tight tracking-[-0.045em] sm:text-3xl md:text-4xl">
          Telusuri Prosesnya,
          <span className="intro-heading-accent block bg-clip-text text-transparent">
            Ukur Hasilnya
          </span>
        </h1>
      </section>

      <footer className="absolute bottom-6 left-5 right-5 z-10 flex flex-col items-center gap-3 sm:bottom-8">
        <div className="intro-progress-track h-px w-32 overflow-hidden">
          <div className="intro-progress-fill h-full" />
        </div>
        <p className="intro-status text-[9px] font-medium tracking-wide">
          © 2026 MATH:TRACE • Telusuri Prosesnya, Ukur Hasilnya
        </p>
      </footer>
    </main>
  );
};
