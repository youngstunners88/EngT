/**
 * Content: minimal-pair drills ("think / sink"). Each pair practises one confusion pattern from `lib/phonetics.ts`:
 * `target` is the word to say, `foil` is what the confusion turns it into. Drill words are real game words with
 * stable ids ≥ 1000 (ids 1–30 belong to `words.ts`), so they get SM-2 stats, word clips and Elo ratings like any word.
 */
import type { WordData } from "@/types/game"

export interface DrillPair {
  pattern: string
  target: WordData
  foil: WordData
}

const w = (id: number, word: string, definition: string): WordData => ({ id: String(id), word, definition })

export const DRILL_PAIRS: DrillPair[] = [
  { pattern: "TH>S", target: w(1000, "think", "To use your mind to consider something"), foil: w(1001, "sink", "A basin with a tap for washing") },
  { pattern: "TH>S", target: w(1002, "thin", "Having little width or fat"), foil: w(1003, "sin", "A wrong or bad act") },
  { pattern: "TH>S", target: w(1004, "path", "A track for walking along"), foil: w(1005, "pass", "To go past something") },
  { pattern: "TH>S", target: w(1006, "mouth", "The opening in the face for eating and speaking"), foil: w(1007, "mouse", "A small animal with a long tail") },
  { pattern: "TH>S", target: w(1032, "thing", "An object or idea"), foil: w(1033, "sing", "To make music with your voice") },
  { pattern: "TH>F", target: w(1008, "three", "The number 3"), foil: w(1009, "free", "Not costing anything; not held back") },
  { pattern: "DH>D", target: w(1010, "they", "Those people or things"), foil: w(1011, "day", "Twenty-four hours; the time it is light") },
  { pattern: "DH>D", target: w(1012, "then", "At that time; next"), foil: w(1013, "den", "A wild animal's home") },
  { pattern: "V>W", target: w(1014, "vest", "A sleeveless garment worn on the body"), foil: w(1015, "west", "The direction where the sun sets") },
  { pattern: "V>W", target: w(1016, "vine", "A climbing plant, such as one that grows grapes"), foil: w(1017, "wine", "A drink made from grapes") },
  { pattern: "V>B", target: w(1034, "very", "To a high degree"), foil: w(1035, "berry", "A small round fruit") },
  { pattern: "W>V", target: w(1018, "wet", "Covered with water"), foil: w(1019, "vet", "A doctor for animals") },
  { pattern: "V>F", target: w(1036, "van", "A vehicle for carrying goods"), foil: w(1037, "fan", "A device that moves air") },
  { pattern: "IH>IY", target: w(1020, "ship", "A large boat"), foil: w(1021, "sheep", "A farm animal with a woolly coat") },
  { pattern: "IH>IY", target: w(1022, "fit", "The right size; healthy"), foil: w(1023, "feet", "The parts of the body you stand on") },
  { pattern: "IH>IY", target: w(1024, "live", "To be alive; to have a home somewhere"), foil: w(1025, "leave", "To go away from a place") },
  { pattern: "IH>EH", target: w(1026, "pin", "A thin metal point for holding things"), foil: w(1027, "pen", "A tool for writing with ink") },
  { pattern: "IH>EH", target: w(1028, "bit", "A small piece"), foil: w(1029, "bet", "To risk money on a result") },
  { pattern: "IH>EH", target: w(1030, "sit", "To rest on a seat"), foil: w(1031, "set", "To put something in place") },
  { pattern: "R>L", target: w(1038, "right", "Correct; the opposite of left"), foil: w(1039, "light", "Brightness that lets you see") },
  { pattern: "R>L", target: w(1040, "rock", "A hard piece of stone"), foil: w(1041, "lock", "A device that keeps a door shut") },
  { pattern: "L>R", target: w(1042, "load", "Something carried; to fill with goods"), foil: w(1043, "road", "A way for cars to travel") },
  { pattern: "B>P", target: w(1044, "bear", "A large heavy animal with thick fur"), foil: w(1045, "pear", "A sweet fruit, narrow at the top") },
  { pattern: "B>P", target: w(1046, "big", "Large in size"), foil: w(1047, "pig", "A farm animal with a curly tail") },
  { pattern: "EH>AE", target: w(1048, "bed", "A piece of furniture for sleeping"), foil: w(1049, "bad", "Not good") },
  { pattern: "EH>AE", target: w(1050, "men", "More than one man"), foil: w(1051, "man", "An adult male person") },
  { pattern: "SH>S", target: w(1052, "shoe", "A covering for the foot"), foil: w(1053, "sue", "To take someone to court") },
  { pattern: "CH>SH", target: w(1054, "chair", "A seat for one person"), foil: w(1055, "share", "To give part of something to others") },
  { pattern: "Z>S", target: w(1056, "zip", "A fastener with two rows of teeth"), foil: w(1057, "sip", "To drink a little at a time") },
]

/** Every drill word (targets and foils), for lookups by id. */
export const DRILL_WORDS: WordData[] = DRILL_PAIRS.flatMap((p) => [p.target, p.foil])
