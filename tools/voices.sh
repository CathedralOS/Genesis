#!/bin/sh
set -eu
voice(){
 ffmpeg -v error -y -f lavfi -i "flite=text='$2':voice=slt" -af "asetrate=$3,aresample=24000,atempo=$4,apad,atrim=end_sample=100992" -bitexact -ac 1 -c:a pcm_s16le "build/atlas/line-$1.wav"
}
voice 1 'I can see the ridge. The signal is coming from the other side.' 15800 0.94
if [ "${1:-}" = first ]; then exit 0; fi
voice 2 'There it is. Just past the ridge. Are you getting this?' 16200 1.04
voice 3 'Control. I have a visual. Something is moving out there.' 14500 0.87
voice 4 'It was right here all along. Right under the ice.' 16600 0.92
voice 5 'I thought we were the last ones. Listen to this.' 15100 1.02
voice 6 'Keep the channel open. I am going over the ridge.' 15500 1.07
