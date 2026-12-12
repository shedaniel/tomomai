"use client"

import * as React from "react"
import { cn } from "../utils"
import { triggerHaptic } from "../haptics"

interface SidebarContextValue {
  value: string | undefined
  onValueChange: ((value: string) => void) | undefined
}

const SidebarContext = React.createContext<SidebarContextValue>({
  value: undefined,
  onValueChange: undefined,
})

interface SidebarProps extends React.HTMLAttributes<HTMLElement> {
  value?: string
  onValueChange?: (value: string) => void
}

const Sidebar = React.forwardRef<HTMLElement, SidebarProps>(
  ({ className, value, onValueChange, children, ...props }, ref) => (
    <SidebarContext.Provider value={{ value, onValueChange }}>
      <nav
        ref={ref}
        className={cn(
          "flex sm:flex-col flex-row gap-x-1 sm:w-48 w-full shrink-0 overflow-x-auto scrollbar-none scroll-fade-x",
          className
        )}
        {...props}
      >
        {children}
      </nav>
    </SidebarContext.Provider>
  )
)
Sidebar.displayName = "Sidebar"

interface SidebarItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string
  icon?: React.ElementType
  text?: React.ReactNode
  matchPrefix?: boolean
}

const SidebarItem = React.forwardRef<HTMLButtonElement, SidebarItemProps>(
  ({ className, value, icon: Icon, text, matchPrefix = false, onClick, children, ...props }, ref) => {
    const ctx = React.useContext(SidebarContext)
    const isActive =
      ctx.value === value ||
      (matchPrefix && !!ctx.value?.startsWith(value + "/"))

    const itemRef = React.useRef<HTMLButtonElement>(null)
    React.useImperativeHandle(ref, () => itemRef.current!, [])

    React.useEffect(() => {
      const item = itemRef.current
      const nav = item?.parentElement
      if (!isActive || !item || !nav) return

      const revealTab = () => {
        if (nav.scrollWidth <= nav.clientWidth) return
        const tab = item.getBoundingClientRect()
        const viewport = nav.getBoundingClientRect()
        if (tab.left < viewport.left || tab.right > viewport.right) {
          nav.scrollLeft += tab.left - viewport.left - (viewport.width - tab.width) / 2
        }
      }
      revealTab()
      const observer = new ResizeObserver(revealTab)
      observer.observe(nav)
      observer.observe(item)
      return () => observer.disconnect()
    }, [isActive])

    return (
      <button
        ref={itemRef}
        aria-current={isActive ? "page" : undefined}
        data-state={isActive ? "active" : "inactive"}
        className={cn(
          "flex items-center justify-start text-left text-sm whitespace-nowrap shrink-0 md:shrink md:whitespace-normal text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ps-1.5 pe-3 py-1.5 md:my-0.5 rounded-full",
          isActive
            ? "bg-primary/10 text-foreground font-semibold"
            : "hover:text-foreground hover:bg-muted/50",
          className
        )}
        onClick={(e) => {
          triggerHaptic("selection")
          ctx.onValueChange?.(value)
          onClick?.(e)
        }}
        {...props}
      >
        {Icon && (
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-full me-2", isActive ? "bg-primary text-primary-foreground" : "bg-card")}>
            <Icon className="size-4" />
          </span>
        )}
        {text ?? children}
      </button>
    )
  }
)
SidebarItem.displayName = "SidebarItem"

export { Sidebar, SidebarItem }
export type { SidebarProps, SidebarItemProps }
