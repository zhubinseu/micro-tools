'use client';
import ImageText from './image-to-text';
import Reader from './text-to-speech';

// A new transcript invalidates playback, pending requests and previously generated audio.
export default function ImageReader() {
  return <ImageText speech={(text) => <Reader key={text} ocrText={text} />} />;
}
