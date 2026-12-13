"use client";

import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { EASING } from "@/lib/animation-constants";

type PanelProps = { children: ReactNode; id?: string; onExpanded?: () => void };

function Panel({ children, id, onExpanded }: PanelProps) {
  const present = useIsPresent();
  const reduced = useReducedMotion();

  return (
    <motion.div
      id={id}
      inert={!present}
      onAnimationComplete={present ? onExpanded : undefined}
      className="min-w-0 overflow-clip"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={reduced ? { duration: 0 } : {
        height: { duration: present ? 0.24 : 0.18, ease: EASING.easeOut },
        opacity: { duration: present ? 0.18 : 0.12 },
      }}
    >
      {children}
    </motion.div>
  );
}

export function Expand({ open, ...props }: PanelProps & { open: boolean }) {
  return (
    <AnimatePresence initial={false}>
      {open && <Panel {...props} />}
    </AnimatePresence>
  );
}
