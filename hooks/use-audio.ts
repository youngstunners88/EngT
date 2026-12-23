"use client"

import { useCallback, useRef, useMemo } from "react"

// Define interface for audio functions
export interface AudioFunctions {
  playSuccessCheer: () => void
  playVictoryFanfare: () => void
  playEncouragement: () => void
  playLineClear: () => void
  playPieceDrop: () => void
  playPieceRotate: () => void
  playPieceMove: () => void
  playBackgroundMusic: () => void
  stopBackgroundMusic: () => void
  playAmbientTones: () => void
  playCrash: (intensity: number) => void
  playSnare: () => void
  playGem: () => void
  playBurst: (intensity: number) => void
  playRedemption: () => void
  playHeartbeat: () => void
  /** Piece stowed in the hold slot. */
  playHold: () => void
  /** A piece settled without a hard drop. */
  playLock: () => void
  /** Wrong letter typed. */
  playTypo: () => void
  /** Right letter typed: the pitch climbs as the word fills in. */
  playLetter: (index: number, length: number) => void
  /** A hidden letter revealed. */
  playHint: () => void
  /** The word's fuse is nearly out (one tick per piece). */
  playFuseTick: () => void
  playBoss: () => void
  playJackpot: () => void
  playPerfect: () => void
  playTimeout: () => void
}

// Musical note frequencies (in Hz)
const NOTES = {
  // Octave 3
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  // Octave 4
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  // Octave 5
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  // Octave 6
  C6: 1046.5,
}

export function useAudio(): AudioFunctions {
  const audioContextRef = useRef<AudioContext | null>(null)
  const musicIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const ambientIntervalRef = useRef<NodeJS.Timeout | null>(null)

  const getAudioContext = useCallback((): AudioContext | null => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)()
      }
      return audioContextRef.current
    } catch (error) {
      console.warn("Web Audio API not supported:", error)
      return null
    }
  }, [])

  // Utility function to validate audio parameters
  const isValidAudioParam = useCallback((value: number): boolean => {
    return typeof value === "number" && isFinite(value) && !isNaN(value) && value > 0
  }, [])

  const playTone = useCallback(
    (frequency: number, duration: number, type: OscillatorType = "sine", volume = 0.3, delay = 0): void => {
      try {
        // Validate all parameters
        if (!isValidAudioParam(frequency) || !isValidAudioParam(duration) || !isValidAudioParam(volume)) {
          console.warn("Invalid audio parameters:", { frequency, duration, volume })
          return
        }

        // Clamp values to safe ranges
        const safeFrequency = Math.max(20, Math.min(20000, frequency))
        const safeDuration = Math.max(0.01, Math.min(10, duration))
        const safeVolume = Math.max(0, Math.min(1, volume))
        const safeDelay = Math.max(0, delay)

        const audioContext = getAudioContext()
        if (!audioContext) return

        const playSound = () => {
          try {
            const oscillator = audioContext.createOscillator()
            const gainNode = audioContext.createGain()

            oscillator.connect(gainNode)
            gainNode.connect(audioContext.destination)

            oscillator.frequency.setValueAtTime(safeFrequency, audioContext.currentTime)
            oscillator.type = type

            // Set gain with smooth envelope
            gainNode.gain.setValueAtTime(0, audioContext.currentTime)
            gainNode.gain.linearRampToValueAtTime(safeVolume, audioContext.currentTime + 0.05)
            gainNode.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + safeDuration - 0.05)

            oscillator.start(audioContext.currentTime)
            oscillator.stop(audioContext.currentTime + safeDuration)
          } catch (error) {
            console.warn("Error playing tone:", error)
          }
        }

        if (safeDelay > 0) {
          setTimeout(playSound, safeDelay)
        } else {
          playSound()
        }
      } catch (error) {
        console.warn("Audio playback failed:", error)
      }
    },
    [getAudioContext, isValidAudioParam],
  )

  /** Filtered white-noise burst: the body of crashes, snares and quakes. */
  const playNoise = useCallback(
    (duration: number, volume: number, filterFreq: number, delay = 0, filterType: BiquadFilterType = "lowpass"): void => {
      const audioContext = getAudioContext()
      if (!audioContext) return
      const run = () => {
        try {
          const length = Math.max(1, Math.floor(audioContext.sampleRate * duration))
          const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate)
          const data = buffer.getChannelData(0)
          for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2
          const source = audioContext.createBufferSource()
          source.buffer = buffer
          const filter = audioContext.createBiquadFilter()
          filter.type = filterType
          filter.frequency.value = Math.max(20, Math.min(20000, filterFreq))
          const gain = audioContext.createGain()
          gain.gain.value = Math.max(0, Math.min(1, volume))
          source.connect(filter)
          filter.connect(gain)
          gain.connect(audioContext.destination)
          source.start()
        } catch (error) {
          console.warn("Error playing noise:", error)
        }
      }
      if (delay > 0) setTimeout(run, delay)
      else run()
    },
    [getAudioContext],
  )

  const playChord = useCallback(
    (frequencies: number[], duration: number, volume = 0.1, delay = 0): void => {
      if (!Array.isArray(frequencies) || frequencies.length === 0) {
        console.warn("Invalid frequencies array:", frequencies)
        return
      }

      const validFrequencies = frequencies.filter((freq) => isValidAudioParam(freq))
      if (validFrequencies.length === 0) {
        console.warn("No valid frequencies in chord:", frequencies)
        return
      }

      const chordVolume = volume / validFrequencies.length
      validFrequencies.forEach((freq) => {
        playTone(freq, duration, "sine", chordVolume, delay)
      })
    },
    [playTone, isValidAudioParam],
  )

  // Return memoized audio functions to prevent unnecessary re-renders
  return useMemo(
    () => ({
      playSuccessCheer: () => {
        // Play a celebratory ascending chord progression
        const notes = [
          { freq: NOTES.C5, delay: 0 },
          { freq: NOTES.E5, delay: 100 },
          { freq: NOTES.G5, delay: 200 },
          { freq: NOTES.C6, delay: 300 },
        ]

        notes.forEach(({ freq, delay }) => {
          playTone(freq, 0.4, "triangle", 0.4, delay)
        })

        // Add some sparkle with higher frequency tones
        setTimeout(() => {
          for (let i = 0; i < 8; i++) {
            setTimeout(() => {
              const sparkleFreq = 1500 + Math.random() * 800
              playTone(sparkleFreq, 0.15, "sine", 0.2)
            }, i * 60)
          }
        }, 400)
      },

      playVictoryFanfare: () => {
        // More elaborate victory sound
        const melody = [
          { freq: NOTES.C5, delay: 0, duration: 0.2 },
          { freq: NOTES.E5, delay: 200, duration: 0.2 },
          { freq: NOTES.G5, delay: 400, duration: 0.2 },
          { freq: NOTES.C6, delay: 600, duration: 0.4 },
          { freq: NOTES.G5, delay: 1000, duration: 0.2 },
          { freq: NOTES.C6, delay: 1200, duration: 0.6 },
        ]

        melody.forEach(({ freq, delay, duration }) => {
          playTone(freq, duration, "triangle", 0.5, delay)
        })

        // Add celebratory bells
        setTimeout(() => {
          for (let i = 0; i < 12; i++) {
            setTimeout(() => {
              const bellFreq = 2000 + Math.random() * 1000
              playTone(bellFreq, 0.3, "sine", 0.15)
            }, i * 100)
          }
        }, 800)
      },

      playEncouragement: () => {
        // Encouraging "ding" sound
        const notes = [
          { freq: NOTES.A5, delay: 0 },
          { freq: NOTES.C6, delay: 100 },
          { freq: NOTES.E5, delay: 200 },
        ]

        notes.forEach(({ freq, delay }) => {
          playTone(freq, 0.3, "sine", 0.3, delay)
        })
      },

      playLineClear: () => {
        playTone(800, 0.2, "square", 0.2)
      },

      playPieceDrop: () => {
        playTone(200, 0.1, "square", 0.1)
      },

      playPieceRotate: () => {
        playTone(400, 0.05, "triangle", 0.1)
      },

      playPieceMove: () => {
        playTone(300, 0.03, "square", 0.05)
      },

      // ── Living-board SFX (see hooks/use-game-fx.ts) ────────────────────
      /** Impact. intensity 0..1 scales weight and length. */
      playCrash: (intensity: number) => {
        const k = Math.max(0.1, Math.min(1, intensity))
        playNoise(0.12 + k * 0.35, 0.15 + k * 0.35, 300 + k * 500)
        playTone(90 - k * 40, 0.15 + k * 0.3, "sine", 0.25 + k * 0.3)
      },

      /** The Snare springs: a sneering descending buzz and a rumble from below. */
      playSnare: () => {
        playTone(220, 0.18, "sawtooth", 0.18)
        playTone(165, 0.18, "sawtooth", 0.18, 120)
        playTone(110, 0.35, "sawtooth", 0.2, 240)
        playNoise(0.6, 0.35, 180, 200)
      },

      /** A gem winks: bright glassy arpeggio. */
      playGem: () => {
        ;[NOTES.E5, NOTES.B5, 1318.51, 2637].forEach((f, i) => playTone(f, 0.25, "sine", 0.22, i * 55))
      },

      /** Word Burst / Letter Strike: a pop and a rising sweep. */
      playBurst: (intensity: number) => {
        playNoise(0.18, 0.2 + intensity * 0.2, 2500, 0, "highpass")
        ;[NOTES.C5, NOTES.G5, NOTES.C6].forEach((f, i) => playTone(f, 0.2, "triangle", 0.25, i * 60))
      },

      /** Redemption: the light. A slow major swell with a choir-like shimmer. */
      playRedemption: () => {
        playChord([NOTES.C5, NOTES.E5, NOTES.G5], 1.6, 0.12)
        playChord([NOTES.F5, NOTES.A5, NOTES.C6], 1.6, 0.1, 500)
        for (let i = 0; i < 10; i++) playTone(1800 + i * 140, 0.4, "sine", 0.08, 300 + i * 90)
      },

      /** Danger heartbeat: lub-dub. */
      playHeartbeat: () => {
        playTone(55, 0.14, "sine", 0.45)
        playTone(50, 0.16, "sine", 0.35, 170)
      },

      playHold: () => {
        playNoise(0.12, 0.12, 1800, 0, "bandpass")
        playTone(NOTES.E4, 0.08, "triangle", 0.12)
        playTone(NOTES.B4, 0.1, "triangle", 0.1, 60)
      },

      playLock: () => {
        playTone(140, 0.06, "square", 0.06)
        playNoise(0.05, 0.08, 900)
      },

      playTypo: () => {
        playTone(150, 0.12, "square", 0.12)
        playTone(110, 0.14, "square", 0.1, 60)
      },

      playLetter: (index: number, length: number) => {
        const scale = [NOTES.C5, NOTES.D5, NOTES.E5, NOTES.G5, NOTES.A5, NOTES.C6, 1174.66, 1318.51, 1567.98, 1760]
        const step = Math.min(scale.length - 1, Math.round((index / Math.max(1, length - 1)) * Math.min(length - 1, scale.length - 1)))
        playTone(scale[step], 0.07, "triangle", 0.14)
      },

      playHint: () => {
        playTone(NOTES.A5, 0.18, "sine", 0.16)
        playTone(NOTES.E5, 0.22, "sine", 0.12, 90)
      },

      playFuseTick: () => {
        playTone(1250, 0.04, "square", 0.08)
        playNoise(0.04, 0.1, 4000, 0, "highpass")
      },

      /** A boss word arrives: a low brass hit and a drum. */
      playBoss: () => {
        playTone(NOTES.C3, 0.7, "sawtooth", 0.16)
        playTone(155.56, 0.7, "sawtooth", 0.12)
        playTone(NOTES.G3, 0.7, "sawtooth", 0.1)
        playNoise(0.5, 0.35, 220)
        playTone(65, 0.5, "sine", 0.45, 380)
        playNoise(0.4, 0.3, 200, 380)
      },

      /** Two or more gems at once: a cascade of coins. */
      playJackpot: () => {
        for (let i = 0; i < 9; i++) playTone(1300 + ((i * 377) % 900), 0.16, "sine", 0.16, i * 55)
        ;[NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6].forEach((f, i) => playTone(f, 0.3, "triangle", 0.2, 500 + i * 70))
      },

      /** Board cleared to nothing: a bright fanfare. */
      playPerfect: () => {
        const melody = [NOTES.G4, NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6]
        melody.forEach((f, i) => playTone(f, 0.25, "triangle", 0.28, i * 90))
        playChord([NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6], 1.4, 0.16, 470)
      },

      /** The word got away: a falling "womp". */
      playTimeout: () => {
        playTone(NOTES.G3, 0.22, "triangle", 0.2)
        playTone(NOTES.E3, 0.22, "triangle", 0.2, 180)
        playTone(NOTES.C3, 0.45, "triangle", 0.22, 360)
      },

      playBackgroundMusic: () => {
        // Clear any existing music interval
        if (musicIntervalRef.current) {
          clearInterval(musicIntervalRef.current)
          musicIntervalRef.current = null
        }

        try {
          let measureCount = 0
          const beatsPerMinute = 120
          const beatDuration = (60 / beatsPerMinute) * 1000 // milliseconds per beat
          const measureDuration = beatDuration * 4 // 4/4 time signature

          // Validate timing values
          if (!isValidAudioParam(beatDuration) || !isValidAudioParam(measureDuration)) {
            console.warn("Invalid timing values for background music")
            return
          }

          // Classical chord progressions in C major
          const chordProgressions = [
            // Progression 1: I-vi-IV-V (C-Am-F-G)
            [
              [NOTES.C4, NOTES.E4, NOTES.G4], // C major
              [NOTES.A3, NOTES.C4, NOTES.E4], // A minor
              [NOTES.F3, NOTES.A3, NOTES.C4], // F major
              [NOTES.G3, NOTES.B3, NOTES.D4], // G major
            ],
            // Progression 2: I-V-vi-IV (C-G-Am-F)
            [
              [NOTES.C4, NOTES.E4, NOTES.G4], // C major
              [NOTES.G3, NOTES.B3, NOTES.D4], // G major
              [NOTES.A3, NOTES.C4, NOTES.E4], // A minor
              [NOTES.F3, NOTES.A3, NOTES.C4], // F major
            ],
          ]

          // Melody patterns that work over the chord progressions
          const melodyPatterns = [
            // Pattern 1: Gentle ascending and descending
            [NOTES.C5, NOTES.D5, NOTES.E5, NOTES.D5, NOTES.C5, NOTES.B4, NOTES.A4, NOTES.G4],
            // Pattern 2: Arpeggiated
            [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.E5, NOTES.C5, NOTES.G4, NOTES.C5, NOTES.E5],
          ]

          const playMeasure = () => {
            try {
              const progressionIndex = Math.floor(measureCount / 4) % chordProgressions.length
              const chordIndex = measureCount % 4
              const currentChords = chordProgressions[progressionIndex]
              const currentChord = currentChords[chordIndex]

              // Validate chord data
              if (!Array.isArray(currentChord) || currentChord.length === 0) {
                console.warn("Invalid chord data:", currentChord)
                return
              }

              // Play chord (bass notes)
              playChord(currentChord, measureDuration / 1000, 0.08)

              // Play melody on beats 1 and 3
              const melodyIndex = Math.floor(measureCount / 8) % melodyPatterns.length
              const melody = melodyPatterns[melodyIndex]

              if (!Array.isArray(melody) || melody.length === 0) {
                console.warn("Invalid melody data:", melody)
                return
              }

              const noteIndex = (measureCount * 2) % melody.length

              // Beat 1
              if (melody[noteIndex] && isValidAudioParam(melody[noteIndex])) {
                playTone(melody[noteIndex], beatDuration / 1000, "sine", 0.06)
              }

              // Beat 3
              setTimeout(() => {
                const nextNoteIndex = (noteIndex + 1) % melody.length
                if (melody[nextNoteIndex] && isValidAudioParam(melody[nextNoteIndex])) {
                  playTone(melody[nextNoteIndex], beatDuration / 1000, "sine", 0.06)
                }
              }, beatDuration * 2)

              measureCount++
            } catch (error) {
              console.warn("Error in playMeasure:", error)
            }
          }

          // Start the musical loop
          playMeasure() // Play immediately
          musicIntervalRef.current = setInterval(playMeasure, measureDuration)
        } catch (error) {
          console.warn("Error starting background music:", error)
        }
      },

      stopBackgroundMusic: () => {
        try {
          if (musicIntervalRef.current) {
            clearInterval(musicIntervalRef.current)
            musicIntervalRef.current = null
          }
          if (ambientIntervalRef.current) {
            clearTimeout(ambientIntervalRef.current)
            ambientIntervalRef.current = null
          }
          console.log("Background music stopped")
        } catch (error) {
          console.warn("Error stopping background music:", error)
        }
      },

      playAmbientTones: () => {
        try {
          // Clear any existing ambient interval
          if (ambientIntervalRef.current) {
            clearTimeout(ambientIntervalRef.current)
            ambientIntervalRef.current = null
          }

          // Soft ambient bells that complement the main music
          const ambientNotes = [NOTES.C6, NOTES.E5, NOTES.G5, NOTES.A5, NOTES.F5]

          const playRandomAmbient = () => {
            try {
              if (Math.random() < 0.25) {
                // 25% chance every interval
                const note = ambientNotes[Math.floor(Math.random() * ambientNotes.length)]
                if (isValidAudioParam(note)) {
                  playTone(note, 2.0, "sine", 0.03)
                }
              }
            } catch (error) {
              console.warn("Error playing ambient tone:", error)
            }
          }

          // Play ambient tones every 6-10 seconds
          const scheduleNext = () => {
            try {
              const delay = 6000 + Math.random() * 4000
              ambientIntervalRef.current = setTimeout(() => {
                playRandomAmbient()
                scheduleNext()
              }, delay)
            } catch (error) {
              console.warn("Error scheduling ambient tone:", error)
            }
          }

          scheduleNext()
        } catch (error) {
          console.warn("Error starting ambient tones:", error)
        }
      },
    }),
    [playTone, playChord, playNoise, isValidAudioParam],
  )
}
