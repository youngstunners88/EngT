#!/usr/bin/env bash
# itch.io trailer (~25 s, 1280×720, H.264 + AAC) from the capture recordings (scripts/itch/capture.mjs) and the owner's
# own track "ZULU" (public/audio/music/track-9.mp3), plus the page GIF. ffmpeg only. Cut points come from raw/*.marks.json + offsets
# checked by eye (the screencast starts ~1.5 s before the first mark).
#   bash scripts/itch/trailer.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
A=distribution/itch/assets
F=node_modules/geist/dist/fonts/geist-sans
BLACK=$F/Geist-Black.ttf
BOLD=$F/Geist-Bold.ttf
OUT=$A/trailer-25s.mp4
W=1280; H=720

# One text card: dark gradient + title + subtitle.
card() { # $1 out $2 seconds $3 title $4 subtitle
  ffmpeg -loglevel error -y -f lavfi -i "color=c=0x0b0720:s=${W}x${H}:d=$2,format=yuv420p" -vf "\
drawtext=fontfile=$BLACK:text='$3':fontcolor=0xfde047:fontsize=96:x=(w-text_w)/2:y=(h-text_h)/2-50:alpha='min(1,t*3)',\
drawtext=fontfile=$BOLD:text='$4':fontcolor=0xf5f3ff:fontsize=38:x=(w-text_w)/2:y=(h)/2+50:alpha='min(1,max(0,(t-0.3)*3))',\
fps=30" -t "$2" -c:v libx264 -crf 18 -pix_fmt yuv420p "$1"
}
# A gameplay clip, cropped to 16:9 around the word banner and the bottom of the board (where the action is), with the
# caption bar at the TOP so it never covers a burst. $1 out $2 src $3 start $4 dur $5 caption
clip() {
  ffmpeg -loglevel error -y -ss "$3" -t "$4" -i "$2" -vf "\
crop=1024:576:0:192,scale=${W}:${H},\
drawbox=x=0:y=0:w=iw:h=84:color=0x0b0720@0.85:t=fill,\
drawtext=fontfile=$BOLD:text='$5':fontcolor=0xfde68a:fontsize=40:x=(w-text_w)/2:y=22,fps=30" -an -c:v libx264 -crf 18 -pix_fmt yuv420p "$1"
}
# The phone recording sits on a blurred copy of itself.
phone() { # $1 out $2 start $3 dur $4 caption
  ffmpeg -loglevel error -y -ss "$2" -t "$3" -i $A/raw/phone.mp4 -filter_complex "\
[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=24:2,eq=brightness=-0.25[bg];\
[0:v]scale=-2:640[fg];[bg][fg]overlay=(W-w)/2:16,\
drawtext=fontfile=$BOLD:text='$4':fontcolor=0xfde68a:fontsize=40:x=(w-text_w)/2:y=h-64:box=1:boxcolor=0x0b0720@0.85:boxborderw=14,fps=30" -an -c:v libx264 -crf 18 -pix_fmt yuv420p "$1"
}

# Cut points are offsets from the moments capture.mjs marks (raw/*.marks.json), so a re-capture that shifts timing by a
# few tenths still cuts in the right place. Offsets were checked by eye against the 2026-12-09 capture.
mark() { python3 -c "import json,sys; print(round(json.load(open(sys.argv[1]))[sys.argv[2]] + float(sys.argv[3]), 2))" "$A/raw/$1.marks.json" "$2" "$3"; }

# The page GIF: the diagonal Word Burst, then the bonus word (desktop, board column only).
ffmpeg -loglevel error -y -ss "$(mark desktop diagonal -0.43)" -t 7.2 -i $A/raw/desktop.mp4 -vf "crop=700:768:162:0,fps=15,scale=420:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" $A/gif-diagonal-burst-and-bonus-word.gif

T=$(mktemp -d)
card  $T/1.mp4 3   "ENGLISH BLOX" "Say it. Spell it. Find every word."
clip  $T/2.mp4 $A/raw/desktop.mp4 "$(mark desktop game -1.82)" 3.6  "Lumen spells it. You say it."
clip  $T/3.mp4 $A/raw/desktop.mp4 "$(mark desktop diagonal 1.67)" 3.2  "Spell it on the board. Any direction."
clip  $T/4.mp4 $A/raw/desktop.mp4 "$(mark desktop bonus 1.23)" 2.8 "Find real words on your own."
phone $T/5.mp4 "$(mark phone diagonal 1.1)" 3.4 "Tap the mic. Play on a phone."
card  $T/6.mp4 4.5 "LEARNS EACH CHILD" "Free. No ads. No tracking. Progress stays on your device."
card  $T/7.mp4 3.5 "ENGLISH BLOX" "Play free on itch.io"

printf "file '%s'\n" $T/1.mp4 $T/2.mp4 $T/3.mp4 $T/4.mp4 $T/5.mp4 $T/6.mp4 $T/7.mp4 > $T/list.txt
ffmpeg -loglevel error -y -f concat -safe 0 -i $T/list.txt -vf "fps=30,format=yuv420p" -c:v libx264 -crf 18 $T/video.mp4
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $T/video.mp4)
ffmpeg -loglevel error -y -i $T/video.mp4 -ss 18 -i public/audio/music/track-9.mp3 -filter_complex \
  "[1:a]atrim=0:$DUR,afade=t=in:st=0:d=1,afade=t=out:st=$(python3 -c "print($DUR-2)"):d=2,volume=0.9[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 160k -shortest -movflags +faststart "$OUT"
rm -rf "$T"
echo "trailer: $OUT ($(du -h "$OUT" | cut -f1), ${DUR}s)"
