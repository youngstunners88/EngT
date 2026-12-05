"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import type { GameState, Piece, WordData, BoardCell, GameEvent } from "@/types/game"
import { WORD_LISTS } from "@/data/words"
import { TETRIS_PIECES } from "@/data/pieces"
import {
  type Board,
  type Pos,
  bottomRowCells,
  decoratePiece,
  findWordOnBoard,
  gemsAmong,
  gemsInRows,
  isDanger,
  pickStrikeCells,
  removeCellsWithGravity,
  riseJunkRow,
  REDEMPTION_ROWS,
} from "@/lib/engine/hazards"

/** How many recent events to keep in state for the feedback layer. */
const EVENT_BUFFER = 12

type NewEvent = Omit<GameEvent, "id">

/** Append events with fresh ids. Pure, so it is safe inside state updaters. */
function withEvents(prev: GameState, list: NewEvent[]): Pick<GameState, "events" | "eventSeq"> {
  if (list.length === 0) return { events: prev.events, eventSeq: prev.eventSeq }
  let seq = prev.eventSeq
  const stamped = list.map((e) => ({ ...e, id: ++seq }))
  return { events: [...prev.events, ...stamped].slice(-EVENT_BUFFER), eventSeq: seq }
}

function snapshot(board: Board, cells: Pos[]) {
  return cells.map((p) => ({ row: p.row, col: p.col, letter: board[p.row][p.col]?.letter ?? "" }))
}

/** Level rises with lines AND with words: learning moves the game forward. */
function levelFor(lines: number, wordsCompleted: number) {
  return Math.floor((lines + wordsCompleted * 2) / 10) + 1
}

/**
 * A word was completed (spelled on the board or typed). Removes `cells`, pays out gems, and if the
 * board was in danger the light also wipes the bottom rows. Returns the new board, points and events.
 */
function resolveWordClear(board: Board, cells: Pos[], wasDanger: boolean, level: number, target: WordData, how: "word-burst" | "letter-strike", streakAfter: number) {
  const word = target.word
  const events: NewEvent[] = []
  let points = 500 * streakAfter
  const gems = gemsAmong(board, cells)
  events.push({
    type: how,
    intensity: Math.min(0.4 + cells.length * 0.08, 1),
    cells: snapshot(board, cells),
    points,
    count: cells.length,
    word,
    wordId: target.id,
  })
  let next = removeCellsWithGravity(board, cells)

  if (wasDanger) {
    const wipe = bottomRowCells(next, REDEMPTION_ROWS)
    const wipeGems = gemsAmong(next, wipe)
    gems.push(...wipeGems)
    const bonus = 1000 * level
    points += bonus
    events.push({ type: "redemption", intensity: 1, cells: snapshot(next, wipe), points: bonus, count: wipe.length, word, wordId: target.id })
    next = removeCellsWithGravity(next, wipe)
  }

  if (gems.length > 0) {
    const gemPoints = 250 * level * gems.length
    points += gemPoints
    events.push({ type: "gem", intensity: 0.7, count: gems.length, points: gemPoints })
  }
  return { board: next, points, events }
}

/** Danger enter / leave events. */
function dangerEvents(wasDanger: boolean, nowDanger: boolean): NewEvent[] {
  if (nowDanger && !wasDanger) return [{ type: "danger", intensity: 0.6 }]
  if (!nowDanger && wasDanger) return [{ type: "relief", intensity: 0.4 }]
  return []
}

function getRandomWord(diff: "easy" | "medium" | "hard", excludeWords: WordData[]): WordData {
  const words = WORD_LISTS[diff]
  const excludeIds = new Set(excludeWords.map((word) => word.id))
  const availableWords = words.filter((word) => !excludeIds.has(word.id))
  if (availableWords.length === 0) {
    return words[Math.floor(Math.random() * words.length)]
  }
  return availableWords[Math.floor(Math.random() * availableWords.length)]
}

function getRandomLetter(targetWord: string): string {
  const allLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
  const targetLetters = targetWord.toUpperCase().split("")
  if (Math.random() < 0.6 && targetLetters.length > 0) {
    return targetLetters[Math.floor(Math.random() * targetLetters.length)]
  }
  return allLetters[Math.floor(Math.random() * allLetters.length)]
}

function createRandomPiece(targetWord: string, level = 1): Piece {
  const pieceTemplate = TETRIS_PIECES[Math.floor(Math.random() * TETRIS_PIECES.length)]
  return decoratePiece({
    row: pieceTemplate.row,
    col: pieceTemplate.col,
    color: pieceTemplate.color,
    blocks: pieceTemplate.blocks.map((block) => ({
      row: block.row,
      col: block.col,
      letter: getRandomLetter(targetWord),
    })),
  }, level)
}

function canMovePiece(piece: Piece, newRow: number, newCol: number, board: (BoardCell | null)[][]): boolean {
  return piece.blocks.every((block) => {
    const boardRow = block.row + newRow
    const boardCol = block.col + newCol
    return boardRow >= 0 && boardRow < 20 && boardCol >= 0 && boardCol < 10 && board[boardRow][boardCol] === null
  })
}

export interface UseGameStateOptions {
  /** When true the drop loop and all player actions are frozen. */
  isPaused?: boolean
  /**
   * Chooses the next target word. Injected by the learning layer
   * (see hooks/use-learning-session.ts). Falls back to random selection.
   * The engine never imports the learner model directly.
   * Returning undefined means "no opinion yet" → random pick.
   */
  pickWord?: (exclude: WordData[]) => WordData | undefined
}

export function useGameState(difficulty: "easy" | "medium" | "hard", options: UseGameStateOptions = {}) {
  const pausedRef = useRef(false)
  pausedRef.current = options.isPaused ?? false
  const pickWordRef = useRef(options.pickWord)
  pickWordRef.current = options.pickWord
  const pickWord = useCallback(
    (exclude: WordData[]) => pickWordRef.current?.(exclude) ?? getRandomWord(difficulty, exclude),
    [difficulty],
  )

  const [gameState, setGameState] = useState<GameState>(() => {
    const initialTargetWord = pickWord([])
    return {
      board: Array(20).fill(null).map(() => Array(10).fill(null)),
      currentPiece: null,
      nextPiece: createRandomPiece(initialTargetWord.word),
      score: 0,
      level: 1,
      lines: 0,
      gameOver: false,
      targetWord: initialTargetWord,
      wordsCompleted: 0,
      streak: 0,
      learnedWords: [],
      completedWords: [],
      showWordAnimation: false,
      events: [],
      eventSeq: 0,
      danger: false,
      combo: 0,
    }
  })

  const dropTimeRef = useRef<number>(1000)
  const lastDropRef = useRef<number>(Date.now())

  const spawnNewPiece = useCallback(() => {
    setGameState((prev) => {
      if (!prev.currentPiece && prev.nextPiece) {
        const newPiece = prev.nextPiece
        const nextPiece = createRandomPiece(prev.targetWord.word, prev.level)
        const gameOver = newPiece.blocks.some(
          (block) => prev.board[block.row + newPiece.row]?.[block.col + newPiece.col] !== null,
        )
        return {
          ...prev,
          currentPiece: gameOver ? null : newPiece,
          nextPiece,
          gameOver,
        }
      }
      return prev
    })
  }, [])

  const placePiece = useCallback(() => {
    setGameState((prev) => {
      if (!prev.currentPiece) return prev
      const piece = prev.currentPiece
      const events: NewEvent[] = []

      // 1. Lock the piece.
      let board: Board = prev.board.map((row) => [...row])
      let snareRow: number | null = null
      piece.blocks.forEach((block) => {
        const boardRow = block.row + piece.row
        const boardCol = block.col + piece.col
        if (boardRow >= 0 && boardRow < 20 && boardCol >= 0 && boardCol < 10) {
          board[boardRow][boardCol] = { letter: block.letter, color: piece.color, kind: block.kind }
          if (block.kind === "snare") snareRow = boardRow
        }
      })

      // 2. Full lines clear (gems on them pay out).
      const completedLines: number[] = []
      for (let row = 0; row < 20; row++) {
        if (board[row].every((cell) => cell !== null)) completedLines.push(row)
      }
      let score = prev.score + completedLines.length * 100 * prev.level
      if (completedLines.length > 0) {
        const lineGems = gemsInRows(board, completedLines)
        const cells = completedLines.flatMap((row) => board[row].map((_, col) => ({ row, col })))
        events.push({ type: "lines", intensity: completedLines.length / 4, count: completedLines.length, cells: snapshot(board, cells) })
        if (lineGems.length > 0) {
          const gemPoints = 250 * prev.level * lineGems.length
          score += gemPoints
          events.push({ type: "gem", intensity: 0.7, count: lineGems.length, points: gemPoints })
        }
        completedLines.forEach((lineIndex) => {
          board.splice(lineIndex, 1)
          board.unshift(Array(10).fill(null))
        })
      }

      // 3. The Snare springs, unless its own line was cleared in the same drop (defused).
      let streak = prev.streak
      let gameOver = false
      if (snareRow !== null && completedLines.includes(snareRow)) {
        events.push({ type: "defused", intensity: 0.6, points: 300 * prev.level })
        score += 300 * prev.level
      } else if (snareRow !== null) {
        // The snare is spent once it springs: its cell becomes ordinary.
        board = board.map((row) => row.map((cell) => (cell?.kind === "snare" ? { ...cell, kind: undefined } : cell)))
        const risen = riseJunkRow(board)
        board = risen.board
        gameOver = risen.overflow
        events.push({ type: "snare", intensity: 0.85, brokeStreak: streak > 0 })
        streak = 0
      }

      // 4. Word Burst: the target spelled left→right or top→bottom bursts off the board.
      const wasDanger = isDanger(board) || prev.danger
      let wordsCompleted = prev.wordsCompleted
      let learnedWords = prev.learnedWords
      let targetWord = prev.targetWord
      let completedWords = prev.completedWords
      let showWordAnimation = prev.showWordAnimation
      const burst = gameOver ? null : findWordOnBoard(board, prev.targetWord.word)
      if (burst) {
        streak += 1
        const result = resolveWordClear(board, burst, wasDanger, prev.level, prev.targetWord, "word-burst", streak)
        board = result.board
        score += result.points
        events.push(...result.events)
        wordsCompleted += 1
        learnedWords = [...learnedWords, prev.targetWord]
        completedWords = [...completedWords, { word: prev.targetWord.word, positions: burst, direction: (burst.length > 1 && burst[1].row === burst[0].row ? [0, 1] : [1, 0]) as [number, number], timestamp: Date.now() }]
        showWordAnimation = true
        targetWord = pickWord(learnedWords)
      }

      // 5. Combo: back-to-back drops that clear something.
      const cleared = completedLines.length > 0 || burst !== null
      const combo = cleared ? prev.combo + 1 : 0
      if (combo >= 2) {
        const comboPoints = 100 * (combo - 1) * prev.level
        score += comboPoints
        events.push({ type: "combo", intensity: Math.min(0.4 + combo * 0.15, 1), count: combo, points: comboPoints })
      }

      // 6. Danger line.
      const danger = !gameOver && isDanger(board)
      events.push(...dangerEvents(prev.danger, danger))

      const lines = prev.lines + completedLines.length
      return {
        ...prev,
        ...withEvents(prev, events),
        board,
        currentPiece: null,
        score,
        lines,
        level: levelFor(lines, wordsCompleted),
        streak,
        wordsCompleted,
        learnedWords,
        targetWord,
        completedWords,
        showWordAnimation,
        danger,
        combo,
        gameOver: prev.gameOver || gameOver,
      }
    })
  }, [pickWord])

  useEffect(() => {
    if (gameState.showWordAnimation) {
      const timer = setTimeout(() => {
        setGameState((prev) => ({ ...prev, showWordAnimation: false }))
      }, 2000)
      return () => clearTimeout(timer)
    }
  }, [gameState.showWordAnimation])

  const movePiece = useCallback(
    (direction: "left" | "right" | "down") => {
      if (pausedRef.current) return
      setGameState((prev) => {
        if (!prev.currentPiece || prev.gameOver) return prev
        const deltaCol = direction === "left" ? -1 : direction === "right" ? 1 : 0
        const deltaRow = direction === "down" ? 1 : 0
        const newRow = prev.currentPiece.row + deltaRow
        const newCol = prev.currentPiece.col + deltaCol
        if (canMovePiece(prev.currentPiece, newRow, newCol, prev.board)) {
          return {
            ...prev,
            currentPiece: { ...prev.currentPiece, row: newRow, col: newCol },
          }
        } else if (direction === "down") {
          lastDropRef.current = Date.now()
          setTimeout(placePiece, 0)
        }
        return prev
      })
    },
    [placePiece],
  )

  const rotatePiece = useCallback(() => {
    if (pausedRef.current) return
    setGameState((prev) => {
      if (!prev.currentPiece || prev.gameOver) return prev
      const rotatedBlocks = prev.currentPiece.blocks.map((block) => ({
        ...block,
        row: block.col,
        col: -block.row,
      }))
      const rotatedPiece = { ...prev.currentPiece, blocks: rotatedBlocks }
      if (canMovePiece(rotatedPiece, prev.currentPiece.row, prev.currentPiece.col, prev.board)) {
        return { ...prev, currentPiece: rotatedPiece }
      }
      return prev
    })
  }, [])

  const dropPiece = useCallback(() => {
    movePiece("down")
  }, [movePiece])

  const hardDrop = useCallback(() => {
    if (pausedRef.current) return
    setGameState((prev) => {
      if (!prev.currentPiece || prev.gameOver) return prev
      let newRow = prev.currentPiece.row
      while (canMovePiece(prev.currentPiece, newRow + 1, prev.currentPiece.col, prev.board)) {
        newRow++
      }
      const droppedPiece = { ...prev.currentPiece, row: newRow }
      const distance = newRow - prev.currentPiece.row
      lastDropRef.current = Date.now()
      setTimeout(placePiece, 0)
      return {
        ...prev,
        ...withEvents(prev, [{
          type: "crash",
          intensity: Math.min(0.2 + distance / 18, 1),
          count: distance,
          cells: droppedPiece.blocks.map((b) => ({ row: b.row + newRow, col: b.col + droppedPiece.col, letter: b.letter })),
        }]),
        currentPiece: droppedPiece,
      }
    })
  }, [placePiece])

  /** Typed the whole target: a Letter Strike destroys up to N blocks carrying its letters, lowest first. */
  const completeTargetWord = useCallback(() => {
    if (pausedRef.current) return
    setGameState((prev) => {
      if (prev.gameOver) return prev
      const word = prev.targetWord.word
      const streak = prev.streak + 1
      const cells = pickStrikeCells(prev.board, word, word.length)
      const result = resolveWordClear(prev.board, cells, prev.danger, prev.level, prev.targetWord, "letter-strike", streak)
      const danger = isDanger(result.board)
      const wordsCompleted = prev.wordsCompleted + 1
      const learnedWords = [...prev.learnedWords, prev.targetWord]
      return {
        ...prev,
        ...withEvents(prev, [...result.events, ...dangerEvents(prev.danger, danger)]),
        board: result.board,
        danger,
        score: prev.score + result.points,
        streak,
        wordsCompleted,
        level: levelFor(prev.lines, wordsCompleted),
        learnedWords,
        targetWord: pickWord(learnedWords),
        completedWords: [...prev.completedWords, {
          word,
          positions: cells,
          direction: [0, 0] as [number, number],
          timestamp: Date.now(),
        }],
        showWordAnimation: true,
      }
    })
  }, [pickWord])

  const resetGame = useCallback(() => {
    const newTargetWord = pickWord([])
    lastDropRef.current = Date.now()
    setGameState({
      board: Array(20).fill(null).map(() => Array(10).fill(null)),
      currentPiece: null,
      nextPiece: createRandomPiece(newTargetWord.word),
      score: 0,
      level: 1,
      lines: 0,
      gameOver: false,
      targetWord: newTargetWord,
      wordsCompleted: 0,
      streak: 0,
      learnedWords: [],
      completedWords: [],
      showWordAnimation: false,
      events: [],
      eventSeq: 0,
      danger: false,
      combo: 0,
    })
  }, [pickWord])

  // Game loop using refs to avoid stale closures
  useEffect(() => {
    const gameLoop = setInterval(() => {
      const now = Date.now()
      if (pausedRef.current) {
        // Hold the drop timer so the piece doesn't fall instantly on resume.
        lastDropRef.current = now
        return
      }
      if (now - lastDropRef.current > dropTimeRef.current) {
        lastDropRef.current = now
        setGameState((prev) => {
          if (prev.gameOver) return prev
          if (prev.currentPiece) {
            const deltaCol = 0
            const deltaRow = 1
            const newRow = prev.currentPiece.row + deltaRow
            const newCol = prev.currentPiece.col + deltaCol
            if (canMovePiece(prev.currentPiece, newRow, newCol, prev.board)) {
              return {
                ...prev,
                currentPiece: { ...prev.currentPiece, row: newRow, col: newCol },
              }
            } else {
              setTimeout(placePiece, 0)
              return prev
            }
          } else if (prev.nextPiece) {
            const newPiece = prev.nextPiece
            const nextPiece = createRandomPiece(prev.targetWord.word, prev.level)
            const gameOver = newPiece.blocks.some(
              (block) => prev.board[block.row + newPiece.row]?.[block.col + newPiece.col] !== null,
            )
            return {
              ...prev,
              currentPiece: gameOver ? null : newPiece,
              nextPiece,
              gameOver,
            }
          }
          return prev
        })
      }
    }, 50)
    return () => clearInterval(gameLoop)
  }, [placePiece])

  // Adjust drop speed based on level
  useEffect(() => {
    // Action pacing: noticeably faster from the start, and each level bites.
    const baseSpeed = difficulty === "easy" ? 800 : difficulty === "medium" ? 650 : 500
    dropTimeRef.current = Math.max(baseSpeed - (gameState.level - 1) * 60, 90)
  }, [gameState.level, difficulty])

  return {
    gameState,
    actions: {
      movePiece,
      rotatePiece,
      dropPiece,
      hardDrop,
      resetGame,
      completeTargetWord,
      spawnNewPiece,
    },
  }
}
