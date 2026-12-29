import type { PropsWithChildren, Ref } from 'react'

export function AppShell({ children, introVisible, mainRef }: PropsWithChildren<{ introVisible: boolean; mainRef: Ref<HTMLElement> }>) {
  return (
    <div className="app-shell grid min-h-dvh grid-rows-[auto_1fr]" inert={introVisible} aria-hidden={introVisible || undefined}>
      <header className="app-shell__header relative mx-auto flex w-full max-w-[1600px] items-center justify-between gap-4 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex items-center gap-3 text-lg font-semibold tracking-tight text-white">
          <img src="/traceback-icon.webp" alt="" className="size-9 rounded-full object-cover" aria-hidden="true" />
          Traceback
        </div>
      </header>
      <main ref={mainRef} tabIndex={-1} className="app-shell__main relative mx-auto flex w-full min-w-0 max-w-[1600px] flex-col justify-center px-4 pt-10 pb-16 focus:outline-none sm:px-6 sm:pt-12 sm:pb-28">
        {children}
      </main>
    </div>
  )
}
