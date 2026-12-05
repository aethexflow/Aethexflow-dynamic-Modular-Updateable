const formats = {
  portrait: { width: 720, height: 1280, label: '9:16 Vertical' },
  square: { width: 720, height: 720, label: '1:1 Square' },
  landscape: { width: 1280, height: 720, label: '16:9 Wide' },
};
export { formats };

export const clamp = (value, lower, upper) => Math.max(lower, Math.min(value, upper));

function linesFor(context, text, width) {
  return text.trim().split(/\n/).flatMap(paragraph => {
    const lines = [];
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? line + ' ' + word : word;
      if (context.measureText(candidate).width > width && line) {
        lines.push(line);
        line = word;
      } else line = candidate;
    }
    return [...lines, line];
  });
}

export function drawFrame(canvas, video, time, edit) {
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  context.fillStyle = '#171820';
  context.fillRect(0, 0, width, height);
  if (!video?.videoWidth || video.readyState < 2) return;

  const xRatio = width / video.videoWidth;
  const yRatio = height / video.videoHeight;
  const scale = edit.fit === 'fit' ? Math.min(xRatio, yRatio) : Math.max(xRatio, yRatio);
  const fittedWidth = video.videoWidth * scale;
  const fittedHeight = video.videoHeight * scale;
  const position = edit.fit === 'fit' ? 0.5 : edit.position / 100;
  context.drawImage(video, (width - fittedWidth) * position, (height - fittedHeight) * position, fittedWidth, fittedHeight);

  function drawOverlay(text, mediaY, title) {
    const side = width * 0.09;
    const fontSize = Math.round(Math.min(width, height) * (title ? 0.057 : 0.047));
    context.font = `${title ? 850 : 700} ${fontSize}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const maxWidth = width - 2 * side - fontSize;
    const lines = linesFor(context, text, maxWidth);
    const gap = fontSize * 1.26;
    const boxHeight = lines.length * gap + fontSize * 0.55;
    const top = mediaY - (title ? 0 : boxHeight);
    const boxWidth = Math.min(maxWidth, Math.max(...lines.map(line => context.measureText(line).width))) + fontSize * 0.9;
    context.fillStyle = title ? '#181622f0' : '#0a0a10e8';
    context.beginPath();
    const left = (width - boxWidth) / 2;
    if (context.roundRect) context.roundRect(left, top, boxWidth, boxHeight, fontSize * 0.37);
    else context.rect(left, top, boxWidth, boxHeight);
    context.fill();
    if (title) {
      context.fillStyle = '#ee284e';
      context.fillRect(left + fontSize * 0.39, top + fontSize * 0.39, fontSize * 0.10, boxHeight - fontSize * 0.78);
    }
    context.fillStyle = '#fff';
    for (let index = 0; index < lines.length; index++) {
      context.fillText(lines[index], width / 2, top + fontSize * 0.27 + (index + 0.5) * gap, maxWidth - fontSize * 0.3);
    }
  }
  if (edit.hook && time < 3) drawOverlay(edit.hook, height * 0.11, true);
  const caption = edit.cues.find(cue => time >= cue.start && time < cue.end);
  if (caption) drawOverlay(caption.text, height * 0.79, false);
}

function waitFor(media, name, ready, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason);
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      media.removeEventListener(name, onEvent);
      media.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };
    const onEvent = () => { if (ready()) { cleanup(); resolve(); } };
    const onError = () => { cleanup(); reject(new Error('This video could not be decoded. Try another MP4 or WebM file.')); };
    const onAbort = () => { cleanup(); reject(signal.reason); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('Opening or seeking this video took too long.')); }, 12_000);
    media.addEventListener(name, onEvent);
    media.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function openSource(url, signal) {
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  try {
    const ready = waitFor(video, 'loadeddata', () => video.readyState >= 2, signal);
    video.src = url;
    if (video.error) throw new Error('This video could not be opened.');
    await ready;
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0.1) {
      throw new Error('Choose a video with a readable picture and duration.');
    }
    return video;
  } catch (error) {
    releaseSource(video);
    throw error;
  }
}

export function releaseSource(video) {
  video?.pause();
  video?.removeAttribute('src');
  video?.load();
}

export async function seekSource(video, time, signal) {
  video.currentTime = Math.min(time, Math.max(0, video.duration - 0.01));
  await waitFor(video, 'seeked', () => !video.seeking && video.readyState >= 2, signal);
}

function selectRecorder(stream) {
  const types = [
    'video/mp4;codecs=avc1.42001f,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const type of types) {
    if (!MediaRecorder.isTypeSupported(type)) continue;
    try { return new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 }); }
    catch { /* Try the next browser encoder. */ }
  }
  throw new Error('This browser cannot encode the video. Try a recent Chrome, Edge, or Safari.');
}

function asBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === type) resolve(blob);
    else reject(new Error('The cover could not be encoded as JPEG.'));
  }, type, quality));
}

export async function exportVideo(url, edit, signal, onProgress) {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('Video export needs a browser with canvas recording. Try a recent Chrome, Edge, or Safari.');
  }
  if (document.hidden) throw new Error('Keep this tab visible during export.');
  const SoundContext = window.AudioContext || window.webkitAudioContext;
  if (edit.audio && !SoundContext) throw new Error('This browser cannot mix audio. Uncheck source audio to export a silent clip.');
  const audio = edit.audio ? new SoundContext() : null;
  const exportCanvas = Object.assign(document.createElement('canvas'), formats[edit.format]);
  let stream;
  let video;
  let recorder;
  let frame = 0;
  try {
    await audio?.resume();
    signal.throwIfAborted();
    video = await openSource(url, signal);
    await seekSource(video, edit.start, signal);
    drawFrame(exportCanvas, video, 0, edit);
    const cover = await asBlob(exportCanvas, 'image/jpeg', 0.92);
    signal.throwIfAborted();
    stream = exportCanvas.captureStream(30);
    if (audio) {
      const destination = audio.createMediaStreamDestination();
      audio.createMediaElementSource(video).connect(destination);
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    } else video.muted = true;

    recorder = selectRecorder(stream);
    const duration = edit.end - edit.start;
    const movie = await new Promise((resolve, reject) => {
      const chunks = [];
      let settled = false;
      let renderedTime = 0;
      const cleanup = () => {
        clearTimeout(timeout);
        cancelAnimationFrame(frame);
        video.pause();
        document.removeEventListener('visibilitychange', onVisibility);
        signal.removeEventListener('abort', onAbort);
      };
      const fail = error => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };
      const stop = () => {
        video.pause();
        if (recorder.state !== 'inactive') recorder.stop();
        cancelAnimationFrame(frame);
      };
      const onAbort = () => fail(signal.reason);
      const onVisibility = () => {
        if (document.hidden) fail(new Error('Export paused when this tab was hidden. Return to it and export again.'));
      };
      const timeout = setTimeout(() => fail(new Error('Video export stalled. Try a shorter cut or a different video.')), (duration + 25) * 1000);
      function tick() {
        const elapsed = Math.max(0, video.currentTime - edit.start);
        renderedTime = Math.max(renderedTime, Math.min(duration, elapsed));
        if (elapsed >= duration || video.ended) { stop(); return; }
        drawFrame(exportCanvas, video, elapsed, edit);
        onProgress(Math.min(97, Math.round(100 * elapsed / duration)));
        frame = requestAnimationFrame(tick);
      }
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => fail(new Error('The browser encoder stopped before the clip finished.'));
      recorder.onstop = () => {
        if (settled) return;
        if (!chunks.length || renderedTime < duration - 0.12) {
          fail(new Error('The browser stopped recording before the selected cut finished.'));
          return;
        }
        settled = true;
        cleanup();
        resolve(new Blob(chunks, { type: recorder.mimeType.split(';')[0] }));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      document.addEventListener('visibilitychange', onVisibility);
      try {
        recorder.start();
        video.play().then(() => { if (!settled) tick(); }).catch(() => fail(new Error('The browser could not start recording this clip.')));
      } catch (error) { fail(error); }
    });
    if (movie.type === 'video/webm') {
      const { fixWebm } = await import('./vendor/duration.mjs');
      return { movie: await fixWebm(movie, duration * 1000, { logger: false }), cover };
    }
    return { movie, cover };
  } finally {
    cancelAnimationFrame(frame);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    releaseSource(video);
    await audio?.close().catch(() => {});
  }
}
