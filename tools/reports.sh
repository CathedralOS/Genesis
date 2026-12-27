#!/bin/sh
set -eu
for n in 1 2 3; do
 case "$n" in
   1) frames=96 ;;
   2) frames=144 ;;
   3) frames=120 ;;
 esac
 ffmpeg -y -loglevel error -i "build/atlas/mara-0$n.png" -vf "scale=1672:1672,zoompan=z='1+on*0.001':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=$frames:fps=24:s=418x418,format=yuv420p" -frames:v "$frames" -c:v libvpx -b:v 460k -threads 2 -an "build/atlas/report-$n.webm"
done
