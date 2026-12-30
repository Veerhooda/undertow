# Undertow

[Play the vinyl edition](https://veerhooda.github.io/undertow/)

A mobile-first release page for a fictional artist, Nera, on Low Tide Records. Play the full 1:54 instrumental, scrub through its waveform, loop it, download the MP3 or artwork, and share a link. No sign-in or streaming subscription needed.

![Undertow cover](public/cover.jpg)

## Run locally

Use Node.js 22.12+ and npm. Run `npm ci` followed by `npm run dev`. Open the URL printed by Vite. For a production check, run `npm run build` and then `npm run preview`. The static site in `dist/` uses relative paths.

## Song dedications

Select **Dedicate**, write a short note and choose its reveal time. Preview it or copy the link. The recipient starts playback five seconds before the cue. The message lives in the URL fragment. Anyone with the link can read it, so keep sensitive information out. The regular Share button links to the song alone.

## Listening notes

- Flip the sleeve to reveal five chapter cues. Select a title to play from that point in the same recording.
- In immersive mode, hold the water or press D to descend. Hold for about four seconds to reach 40 metres. The orange fantails swim on the sleeve and in open water. At depth they gather in a heart-shaped current of drifting teal and amber light. Each fish steers around neighbours and changes its tail beat as it accelerates. Three.js renders the bodies and fins from procedural geometry. A Canvas fallback handles browsers without WebGL 2. Keep holding and move to guide it. The Web Audio filter softens the high frequencies and introduces an echo on the way down. Release to scatter the fish and restore the full mix. The depth is an artistic control, not a physical measurement.

- Enter immersive mode and tap the water or move the pointer to send a ripple through the cover. Immersive mode clears the type and increases the refraction. Escape brings the interface back.
- Space toggles playback from the page. Tab to the waveform and use the arrow keys to seek. Reduced-motion settings keep the cover still.
- The waveform uses 12 RMS samples per second measured from the MP3 with FFmpeg and Python. The WebGL fragment shader reads those same levels at the playhead. A regular image stays underneath if WebGL is unavailable.
- Drag the exposed vinyl to seek. One revolution moves thirty seconds through the song. On phones the record slides up from behind the sleeve, leaving the full width for the waveform.

## How the scene works

The sleeve and the underwater view use the same Three.js scene. The swimmer is built from procedural 3D surfaces. A two-bone inverse kinematics solver guides each wrist toward passing fish. Individual hair locks lag behind the head, and the skirt follows the knees. A few curious fish steer through changing arcs around the palms before rejoining the school. Fish share its depth buffer and steer around nearby parts of the body. Tail beats, hand movements and pointer gestures disturb a damped wave grid. A final shader uses the grid to refract the scene.

Run `npm test` to check the wave response and sample the distribution of the school during a sustained dive on phone and desktop layouts.

## Production

Built with Codex, vanilla JavaScript, Vite, GSAP, Lucide, Web Audio and WebGL. Fontsource serves Bodoni Moda, Anton, Manrope and IBM Plex Mono locally. The instrumental and visual assets were generated for this concept with OpenAI Sound and ImageGen respectively.

Next I’d add a release editor that generates the waveform and lets a label set separate desktop and phone focal points for each new cover.
