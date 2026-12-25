"use client"

import { useLearner } from "@/hooks/use-learner"
import { ProgressScreen } from "@/components/progress/progress-screen"
import { MenuMusic } from "@/components/menu-music"

/** /progress — the learner's own data and the grown-up tools (E8). */
export default function ProgressPage() {
  const learner = useLearner()
  return (
    <>
      <MenuMusic />
      <ProgressScreen learner={learner} />
    </>
  )
}
