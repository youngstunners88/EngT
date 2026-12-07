/**
 * Content: pronunciations (ARPAbet, no stress marks) for every game word and drill word.
 * Hand-transcribed for this project from General American / standard British-neutral forms; no dictionary
 * dataset is bundled (see LICENCES.md). Optional sounds are left out (strength = no k), so skipping them is never a "habit". Add a line here whenever a word joins `words.ts` or `drills.ts`;
 * `lib/phonetics.test.ts` fails if one is missing.
 */
export const PRONUNCIATIONS: Record<string, string> = {
  // ── Game words (ids 1–30) ──
  cat: "K AE T", dog: "D AO G", sun: "S AH N", moon: "M UW N", tree: "T R IY", book: "B UH K", fish: "F IH SH",
  bird: "B ER D", car: "K AA R", home: "HH OW M", happy: "HH AE P IY", water: "W AO T ER", music: "M Y UW Z IH K",
  friend: "F R EH N D", school: "S K UW L", garden: "G AA R D AH N", family: "F AE M AH L IY", nature: "N EY CH ER",
  travel: "T R AE V AH L", ocean: "OW SH AH N", beautiful: "B Y UW T AH F AH L", knowledge: "N AA L IH JH",
  adventure: "AE D V EH N CH ER", creative: "K R IY EY T IH V", peaceful: "P IY S F AH L", strength: "S T R EH NG TH",
  wisdom: "W IH Z D AH M", freedom: "F R IY D AH M", courage: "K ER IH JH", mystery: "M IH S T ER IY",
  // ── Drill words (ids ≥ 1000, data/drills.ts) ──
  think: "TH IH NG K", sink: "S IH NG K", thin: "TH IH N", sin: "S IH N", path: "P AE TH", pass: "P AE S",
  mouth: "M AW TH", mouse: "M AW S", three: "TH R IY", free: "F R IY", thing: "TH IH NG", sing: "S IH NG",
  they: "DH EY", day: "D EY", then: "DH EH N", den: "D EH N",
  vest: "V EH S T", west: "W EH S T", vine: "V AY N", wine: "W AY N", wet: "W EH T", vet: "V EH T",
  van: "V AE N", fan: "F AE N", very: "V EH R IY", berry: "B EH R IY",
  ship: "SH IH P", sheep: "SH IY P", fit: "F IH T", feet: "F IY T", live: "L IH V", leave: "L IY V",
  pin: "P IH N", pen: "P EH N", bit: "B IH T", bet: "B EH T", sit: "S IH T", set: "S EH T",
  light: "L AY T", right: "R AY T", lock: "L AA K", rock: "R AA K", road: "R OW D", load: "L OW D",
  pear: "P EH R", bear: "B EH R", pig: "P IH G", big: "B IH G", bed: "B EH D", bad: "B AE D", men: "M EH N", man: "M AE N",
  sip: "S IH P", shoe: "SH UW", sue: "S UW", chair: "CH EH R", share: "SH EH R", chip: "CH IH P", zip: "Z IH P",
  // ── Frequent recogniser outputs worth pinning ──
  fesh: "F EH SH", tink: "T IH NG K", wery: "W EH R IY", dat: "D AE T", dis: "D IH S", this: "DH IH S", that: "DH AE T",
}
