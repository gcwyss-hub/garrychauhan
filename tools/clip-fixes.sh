#!/bin/bash
# Two small fixes to clips that were already exported (run once, on the first exports):
#  coins.mp4  the last two frames belonged to the next shot of the reel
#  rotor.mp4  only 1.2 seconds long, so it plays forward and back and the loop has no jump
# tools/clip-fixes.sh <folder with the first exports> <out folder>
set -euo pipefail
OPT=(-an -c:v libx264 -profile:v high -preset veryslow -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv -map_metadata -1 -metadata:s:v:0 encoder= -fflags +bitexact -flags:v +bitexact -bsf:v filter_units=remove_types=6 -movflags +faststart)
ffmpeg -nostdin -v error -y -i "$1/coins.mp4" -vf "trim=end_frame=94,setpts=PTS-STARTPTS" "${OPT[@]}" -crf 21 "$2/coins.mp4"
ffmpeg -nostdin -v error -y -i "$1/rotor.mp4" -filter_complex "[0]split[a][b];[b]reverse,trim=start_frame=1:end_frame=35,setpts=PTS-STARTPTS[c];[a][c]concat=n=2" "${OPT[@]}" -crf 21 "$2/rotor.mp4"
